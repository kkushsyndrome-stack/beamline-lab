// Tests of the nine MR physics practicals (src/content/t_mrphys.js): registration, structure, every link into the lab, and every numeric
// answer recomputed through the lab's own functions (BL.mr, BL.mr.<part>) or by driving the lab's page and reading its tile.
//   node tools/t_mrphys_tut.mjs                 the default run (a few seconds): structure, every go target, every numeric answer recomputed through the lab's functions
//   node tools/t_mrphys_tut.mjs --pages         the full version (about 25 minutes): also reads 35 of the answers off the lab's pages, tile by tile
//   node tools/t_mrphys_tut.mjs --pages=<regex> the same, only for the questions whose key matches (for example --pages=mrpqa)
//   node tools/t_mrphys_tut.mjs --print         print the recomputed value of every numeric question (to fill in or revise an answer)
import { boot } from './dom.mjs';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const PRINT = process.argv.includes('--print');
const PAGES = process.argv.some(a => a === '--pages' || a.startsWith('--pages='));
const T0 = Date.now();
const ONLY = (process.argv.find(a => a.startsWith('--pages=')) || '').slice(8);      // --pages=<regex>: read only the pages whose question key matches (for a quick look)
const here = dirname(fileURLToPath(import.meta.url));
const mods = readdirSync(join(here, '..', 'src', 'mods')).filter(f => /^mrphys.*\.js$/.test(f)).sort().map(f => 'mods/' + f);
const app = boot({ mods, content: ['content/00_refs.js', 'content/c_imaging.js', 'content/c_dm_mrus.js', 'content/c_dm_qa1.js', 'content/t_mrphys.js'], quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => e.file + ': ' + (e.error && e.error.stack || e.error)).join('\n')); process.exit(1); }
const BL = app.BL, mr = BL.mr, C = mr.contrast, SP = mr.spins, E = mr.encoding, K = mr.kspace, A = mr.artefacts, F = mr.fast, D = mr.diffusion, S = mr.safety, QA = mr.qa;
let pass = 0, fail = 0;
const check = (ok, what, detail) => { if (ok) pass++; else fail++; if (!PRINT || !ok) console.log((ok ? 'ok    ' : 'FAIL  ') + what + (detail !== undefined && detail !== '' ? '  [' + detail + ']' : '')); };

// ---------------------------------------------------------------- what the nine practicals must be
const EXPECT = [
  ['mrpcontrast', 'mri'], ['mrpspins', 'mri'], ['mrpencoding', 'mri'], ['mrpkspace', 'mri'], ['mrpartefacts', 'mrsequences'],
  ['mrpfast', 'mrsequences'], ['mrpdiffusion', 'mrsequences'], ['mrpsafety', 'mrsafety'], ['mrpqa', 'qamrus'],
];
const ALLOWED_TAGS = new Set(['b', 'i', 'sub', 'sup', 'br', 'p', 'ul', 'ol', 'li', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td']);
const tutorials = EXPECT.map(e => BL.TUTORIALS.find(t => t.id === e[0]));
const asksOf = s => (s && s.ask ? (Array.isArray(s.ask) ? s.ask : [s.ask]) : []);
const isNum = a => a && a.ans !== undefined && a.ans !== null;

// ---------------------------------------------------------------- helpers for driving the lab's pages
const vtext = id => { const e = app.$('#' + id + ' .ui-tile-value'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; };
const vnum = id => { const m = /-?\d[\d,]*\.?\d*/.exec(vtext(id) || ''); return m ? parseFloat(m[0].replace(/,/g, '')) : NaN; };
const settle = async (n) => { for (let i = 0; i < (n || 6); i++) { app.pump(20); await app.sleep(20); } };
// open a route, give the page time to finish its slices, apply the settings, and read a tile
async function pageValue(route, setup, tile, wait) {
  app.visit(route); await settle(8);
  if (wait) await app.until(wait, 30000);
  if (setup) await setup();
  await settle(12);
  return vnum(tile);
}
const input = async (id, v) => { app.input('#' + id, String(v)); await settle(4); };
const click = async id => { app.click('#' + id); await settle(4); };

// ---------------------------------------------------------------- the recomputed answers (key: tutorial : step : question, all counted from 0)
const T2OF = key => mr.tissue(key, 1.5);
const CALC = {
  // image and contrast: the lab's own signal equations on the tissue table, with the settings of the set-up each step opens
  'mrpcontrast:0:0': () => { const sg = C.signals(C.tissueSet(1.5), { kind: 'se', TR: C.SETUPS.t1w.TR, TE: C.SETUPS.t1w.TE }); return C.contrastValue(sg.wm, sg.csf); },
  'mrpcontrast:0:1': () => C.scanTimeMs(C.SETUPS.t1w.TR, C.SETUPS.t1w.ny, C.SETUPS.t1w.nex) / 1000,
  'mrpcontrast:1:0': () => { const sg = C.signals(C.tissueSet(1.5), { kind: 'se', TR: C.SETUPS.t2w.TR, TE: C.SETUPS.t2w.TE }); return C.contrastValue(sg.gm, sg.wm); },
  'mrpcontrast:1:1': () => { const s = C.SETUPS.t2w, sg = C.signals(C.tissueSet(1.5), { kind: 'se', TR: s.TR, TE: s.TE }); return C.efficiency(C.contrastValue(sg.gm, sg.wm), C.scanTimeMs(s.TR, s.ny, s.nex), s.nex); },
  'mrpcontrast:2:0': () => mr.tiNull(mr.tissue('csf', 1.5).t1, 6000),
  'mrpcontrast:3:0': () => Math.round(mr.tiNull(mr.tissue('fat', 1.5).t1, C.SETUPS.stir.TR)),
  'mrpcontrast:3:1': () => { const set = C.tissueSet(1.5); return C.irAmbiguity(set.fat, set.wm, C.SETUPS.stir.TR, C.SETUPS.stir.TE)[0]; },
  // spins and signal: the lab's own Bloch run (BL.mr.spins.simulate), set up as the step says
  'mrpspins:0:0': () => SP.expected(SP.defaults('fid')).flip,
  'mrpspins:0:1': () => SP.expected(SP.defaults('fid')).tau90,
  'mrpspins:1:0': () => SP.simulate(SP.defaults('inversion'), 16).ev.zero,
  'mrpspins:2:0': () => SP.simulate(SP.defaults('echo'), 16).ev.echo,
  'mrpspins:2:1': () => { const c = SP.defaults('echo'), a = SP.simulate(Object.assign({}, c, { TE: 40 }), 16).ev.echo, b = SP.simulate(Object.assign({}, c, { TE: 100 }), 16).ev.echo; return SP.t2FromEchoes(40, a, 100, b); },
  'mrpspins:3:0': () => SP.simulate(SP.defaults('gre'), 16).ev.echo,
  'mrpspins:4:0': () => SP.expected(SP.defaults('steady')).ernst,
  'mrpspins:4:1': () => SP.simulate(SP.defaults('steady'), 16).ev.steady,
  // spatial encoding
  'mrpencoding:0:0': () => E.sliceThickness(E.rfBandwidthOf('sinc', 4, 2), 10),
  'mrpencoding:0:1': () => E.sliceOffset(1500, 10),
  'mrpencoding:1:0': () => E.readFOV(32000, 3.1),
  'mrpencoding:1:1': () => E.fatShiftPixels(3, E.bandwidthPerPixel(32000, 128)),
  'mrpencoding:2:0': () => E.phaseFOV(0.08, 1),
  'mrpencoding:2:1': () => E.phaseFOV(0.2, 1),
  'mrpencoding:3:0': () => E.scanTime(128, 500, 1),
  // k-space
  'mrpkspace:0:0': () => 100 * K.decayWeights('sequential', 128, 0.8, 60)[64],
  'mrpkspace:0:1': () => K.mainWidth(K.psfOf(K.decayWeights('centric', 128, 0.8, 60), 8 * 128), 128),
  'mrpkspace:1:0': () => K.gridRelations({ nx: 64, ny: 64, fovX: 240, fovY: 240 }).dky * 1000,
  'mrpkspace:1:1': () => K.gridRelations({ nx: 64, ny: 64, fovX: 240, fovY: 240 }).kmaxY * 1000,
  'mrpkspace:2:0': () => K.psfWidth(K.pattern('partial', 64, { frac: 0.625 })) / K.psfWidth(K.pattern('full', 64)),
  'mrpkspace:3:0': () => 100 / 32,
  'mrpkspace:3:1': () => K.mainWidth(K.psfOf(K.pattern('full', 32), Math.max(8 * 32, 256)), 32) * 100 / 32,
  // artefacts: the lab's own functions for the cause, and the page for the tile that needs the whole simulation
  'mrpartefacts:0:0': () => A.extent(A.scene('head'), 'y') - 190,
  'mrpartefacts:0:1': () => A.runSync(A.cases.par.renderGen({ R: 4, nc: 8 })).info.snr,
  'mrpartefacts:1:0': () => A.csPixels(3, 100),
  'mrpartefacts:1:1': () => A.oppositeTE(mr.fatWaterHz(3)),
  'mrpartefacts:2:0': () => { const dB = Math.abs(A.dipole(40, 1.5, 6, -30, 15)(-30, 15 + 12)); return A.displacementPx(dB, 150); },
  'mrpartefacts:3:0': () => Math.abs(A.ghostSpacing(500, 1, 128, 0.25)),
  // fast imaging
  'mrpfast:0:0': () => F.scanTime({ TR: 4000, ny: 128, nex: 2, etl: 16 }) / 1000,
  'mrpfast:0:1': () => F.tsePsf(128, 16, 10, T2OF('gm').t2, 1).fwhm,
  'mrpfast:1:0': () => F.effectiveTE(128, 16, 10, 8),
  'mrpfast:1:1': () => F.tsePsf(128, 16, 10, T2OF('gm').t2, 8).fwhm,
  'mrpfast:2:0': () => F.epiShiftPixels(1.5 * mr.larmor(1.5), 128, 0.6, 1),
  'mrpfast:2:1': () => F.epiShiftPixels(1.5 * mr.larmor(1.5), 128, 0.6, 2),
  'mrpfast:3:0': () => 128 / 2,
  'mrpfast:4:0': () => F.scanTime(timeOpts({ R: 2, pf: 0.75 })) / 1000,
  'mrpfast:4:1': () => F.snrFactor(timeOpts({ R: 2, pf: 0.75 })) / F.snrFactor(timeOpts({})),
  // diffusion
  'mrpdiffusion:0:0': () => D.bValue(30, 10, 25),
  'mrpdiffusion:0:1': () => D.gradientForB(1000, 20, 40),
  'mrpdiffusion:1:0': () => D.tensor(1.7, 0.4, 0.3).fa,
  'mrpdiffusion:1:1': () => D.adcDir([1.7, 0.4, 0.3], [Math.cos(45 * Math.PI / 180), Math.sin(45 * Math.PI / 180), 0]),
  'mrpdiffusion:2:0': () => -100 * D.expectedFit([0, 3000], 1, D.limit('iceWater').value, 1 / 25).bias,
  // safety
  'mrpsafety:0:0': () => S.peakAxial('shielded', 'saturated'),
  'mrpsafety:0:1': () => S.contourDistance('shielded', 1.5, 0.0005).axial,
  'mrpsafety:1:0': () => S.heliumGas(1500, 738),
  'mrpsafety:1:1': () => 100 * S.o2Mixed(S.heliumGas(1500, 738) * 0.05, 6 * 4.5 * 3),
  'mrpsafety:2:0': () => S.dbdt(200, 250),
  'mrpsafety:2:1': () => 100 * S.dbdt(200, 250) / S.eq1(S.rampTime(40, 200)),
  'mrpsafety:2:2': () => S.leq1h([78, 95, 105], [5, 10, 15]),
  'mrpsafety:3:0': () => S.sequence(S.defaultConfig()).sar,
  'mrpsafety:3:1': () => S.sequence(Object.assign(S.defaultConfig(), { ref: 120 })).sar,
  'mrpsafety:4:0': () => S.peakGradient('shielded', 3),
  // quality assurance: the lab's own simulated phantom and tests
  'mrpqa:0:0': () => { const an = qaRun({ gscale: 2 }).raw; return Math.max(an.diam.maxAbsDev, Math.abs(an.length.dev)); },
  'mrpqa:1:0': () => qaRun({ shade: 20 }).raw.piu.piu,
  'mrpqa:1:1': () => qaRun({ ghost: 4 }).raw.ghost.percent,
  'mrpqa:2:0': () => qaRun({ thick: 6.5 }).rows.find(r => r.id === 'thickness').value,
  'mrpqa:2:1': () => qaRun({ thick: 6.5 }).raw.snr1.snr / qaRun({}).raw.snr1.snr,
};
function timeOpts(x) {
  const o = Object.assign({}, F.KINDS.tse, { kind: 'tse', R: 1, pf: 1 }, x);
  o.sliceMs = o.nz > 1 ? 0 : F.sliceMs(o.kind, { TE: o.TE, etl: o.etl, esp: o.esp });
  return o;
}
function qaRun(over) { const P = Object.assign(QA.sim.defaults(1.5), over), set = QA.sim.makeSet(P, QA.sim.KINDS); return QA.analyse(set); }
const PAGE = {};

// ---------------------------------------------------------------- the same numbers as a trainee reads them off the lab's pages (a sample of the answers)
const PAGECHECK = [
  ['mrpcontrast:0:0', 'mrphys-contrast-t1w', null, 'mrphys-contrast-t-contrast'],
  ['mrpcontrast:0:1', 'mrphys-contrast-t1w', null, 'mrphys-contrast-t-time'],
  ['mrpcontrast:1:0', 'mrphys-contrast-t2w', null, 'mrphys-contrast-t-contrast'],
  ['mrpcontrast:1:1', 'mrphys-contrast-t2w', null, 'mrphys-contrast-t-perTime'],
  ['mrpencoding:1:0', 'mrphys-encoding-read', null, 'mrphys-encoding-tile-fov'],
  ['mrpencoding:1:1', 'mrphys-encoding-read', async () => { await click('mrphys-encoding-b0-3'); }, 'mrphys-encoding-tile-shift'],
  ['mrpencoding:2:0', 'mrphys-encoding-phase', null, 'mrphys-encoding-tile-pefov'],
  ['mrpkspace:1:0', 'mrphys-kspace-grid', null, 'mrphys-kspace-tile-dk'],
  ['mrpkspace:2:0', 'mrphys-kspace-partial', null, 'mrphys-kspace-tile-wide'],
  ['mrpfast:0:0', 'mrphys-fast-tse', null, 'mrphys-fast-t-time'],
  ['mrpfast:0:1', 'mrphys-fast-tse', null, 'mrphys-fast-t-fwhm'],
  ['mrpfast:2:0', 'mrphys-fast-epi', null, 'mrphys-fast-t-shift'],
  ['mrpdiffusion:0:0', 'mrphys-diffusion-bvalue', null, 'mrphys-diffusion-tile-b'],
  ['mrpdiffusion:1:0', 'mrphys-diffusion-aniso', null, 'mrphys-diffusion-tile-fa'],
  ['mrpsafety:0:0', 'mrphys-safety-field', null, 'mrphys-safety-tile-peak'],
  ['mrpsafety:0:1', 'mrphys-safety-field', null, 'mrphys-safety-tile-d05'],
  ['mrpsafety:1:0', 'mrphys-safety-field', null, 'mrphys-safety-tile-hegas'],
  ['mrpsafety:1:1', 'mrphys-safety-field', null, 'mrphys-safety-tile-o2'],
  ['mrpsafety:2:0', 'mrphys-safety-gradient', null, 'mrphys-safety-tile-dbdt'],
  ['mrpsafety:2:1', 'mrphys-safety-gradient', null, 'mrphys-safety-tile-ratio'],
  ['mrpsafety:2:2', 'mrphys-safety-gradient', null, 'mrphys-safety-tile-l1h'],
  ['mrpsafety:3:0', 'mrphys-safety-rf', null, 'mrphys-safety-tile-sar'],
  ['mrpsafety:3:1', 'mrphys-safety-rf', async () => { await input('mrphys-safety-rf-ref', 120); }, 'mrphys-safety-tile-sar'],
  ['mrpsafety:4:0', 'mrphys-safety-device', async () => { await click('mrphys-safety-scan-field-3'); }, 'mrphys-safety-tile-scangrad'],
  ['mrpartefacts:0:0', 'mrphys-artefacts-sampling', async () => { await app.until(() => !!app.$('#mrphys-artefacts-fold-t-over .ui-tile-value'), 30000); }, 'mrphys-artefacts-fold-t-over'],
  ['mrpartefacts:0:1', 'mrphys-artefacts-sampling', async () => { await click('mrphys-artefacts-pick-par'); await app.until(() => !!app.$('#mrphys-artefacts-par-t-snr .ui-tile-value'), 60000); }, 'mrphys-artefacts-par-t-snr'],
  ['mrpartefacts:1:0', 'mrphys-artefacts-field', async () => { await click('mrphys-artefacts-cs-b0-3'); }, 'mrphys-artefacts-cs-t-shiftpx'],
  ['mrpartefacts:1:1', 'mrphys-artefacts-field', async () => { await click('mrphys-artefacts-cs-b0-3'); }, 'mrphys-artefacts-cs-t-opp'],
  ['mrpartefacts:2:0', 'mrphys-artefacts-field', async () => { await click('mrphys-artefacts-pick-susc'); await app.until(() => !!app.$('#mrphys-artefacts-susc-t-dispt .ui-tile-value'), 60000); }, 'mrphys-artefacts-susc-t-dispt'],
  ['mrpartefacts:3:0', 'mrphys-artefacts-motion', async () => { await app.until(() => !!app.$('#mrphys-artefacts-ghost-t-spacing .ui-tile-value'), 60000); }, 'mrphys-artefacts-ghost-t-spacing'],
  ['mrpfast:3:0', 'mrphys-fast-epi', null, 'mrphys-fast-t-where'],
  ['mrpqa:0:0', 'mrphys-qa-phantom', async () => { await click('mrphys-qa-reset'); await input('mrphys-qa-gscale', 2); await qaRunPage(); }, 'mrphys-qa-tile-geo'],
  ['mrpqa:1:0', 'mrphys-qa-phantom', async () => { await click('mrphys-qa-reset'); await input('mrphys-qa-shade', 20); await qaRunPage(); }, 'mrphys-qa-tile-piu'],
  ['mrpqa:1:1', 'mrphys-qa-phantom', async () => { await click('mrphys-qa-reset'); await input('mrphys-qa-ghost', 4); await qaRunPage(); }, 'mrphys-qa-tile-ghost'],
  ['mrpqa:2:1', 'mrphys-qa-phantom', async () => { await click('mrphys-qa-reset'); await input('mrphys-qa-thick', 6.5); await qaRunPage(); }, 'mrphys-qa-tile-snr', 'ratio'],
];

// ================================================================ 1. registration and structure
console.log('-- registration and structure');
check(BL.mrphys.problems().length === 0, 'BL.mrphys.problems() is empty with all nine parts loaded', BL.mrphys.problems().join(' | '));
check(EXPECT.every((e, i) => !!tutorials[i]), 'all nine practicals are registered: ' + EXPECT.map(e => e[0]).join(', '), EXPECT.filter((e, i) => !tutorials[i]).map(e => e[0]).join(','));
const REFS_OK = ['mcrobbie', 'aapm100', 'acrphantom2022', 'mhra2026', 'acrmrsafety2024', 'qibadwi2022', 'codata2022', 'ranzcr2021', 'epflcryo'];
const GO_ALL = new Set(BL.mrphys.presets().map(p => p.id));
const nums = [], texts = [];
for (let i = 0; i < EXPECT.length; i++) {
  const [id, mod] = EXPECT[i], t = tutorials[i];
  if (!t) continue;
  const name = id + ': ';
  check(t.modules && t.modules.length === 1 && t.modules[0] === mod && BL.MODULES.some(m => m.id === mod), name + 'supports module ' + mod + ' (it exists)', JSON.stringify(t.modules));
  check(BL.AREAS.some(a => a[0] === t.area) && [1, 2, 3].indexOf(t.level) >= 0 && t.minutes >= 20 && t.minutes <= 30, name + 'area, level and minutes (20 to 30)', t.area + ' ' + t.level + ' ' + t.minutes);
  check(typeof t.title === 'string' && t.title.length >= 20 && t.title.length <= 90, name + 'title says what the trainee will do', t.title);
  const sentences = (t.summary || '').split(/(?<=[.?!])\s+/).filter(Boolean);
  check(sentences.length === 2, name + 'the summary is two sentences', sentences.length + '');
  check(typeof t.needs === 'string' && t.needs.length > 10, name + 'has a needs line');
  const steps = t.steps || [];
  check(steps.length >= 4 && steps.length <= 7, name + 'four to seven steps', String(steps.length));
  const goSteps = steps.filter(s => s.go);
  check(goSteps.length >= steps.length - 1 && goSteps.length >= 3, name + 'every step that uses the lab has a go link', goSteps.length + ' of ' + steps.length);
  let goOk = true, bad = '';
  for (const s of steps) {
    if (!s.go) continue;
    const r = BL.mrphys.resolve(s.go[0].replace(/^mrphys-/, ''));
    if (!Array.isArray(s.go) || s.go.length !== 2 || !/^mrphys-/.test(s.go[0]) || r.kind !== 'part' || r.missing || !r.preset || r.preset.id !== s.go[0].replace(/^mrphys-/, '') || !GO_ALL.has(r.preset.id) || !/^Open /.test(s.go[1])) { goOk = false; bad += ' ' + JSON.stringify(s.go); }
  }
  check(goOk, name + 'every go target resolves to a set-up of the lab, with a label that begins "Open"', bad);
  check(steps.every(s => s.h && s.body), name + 'every step has a heading and a body');
  const asks = steps.flatMap(s => asksOf(s));
  const nNum = asks.filter(isNum).length, nMod = asks.filter(a => !isNum(a) && a.model).length;
  check(nNum >= 2 && nMod >= 1, name + 'at least two numeric and one reasoning question', nNum + ' numeric, ' + nMod + ' reasoning');
  check(typeof t.wrap === 'string' && /real scanner|a real|in practice|a clinic|your own/i.test(t.wrap), name + 'has a wrap that says what a real scanner would add');
  check(Array.isArray(t.refs) && t.refs.length >= 1 && t.refs.every(r => REFS_OK.indexOf(r[0]) >= 0 && BL.REFS[r[0]]), name + 'refs are registered keys', JSON.stringify((t.refs || []).map(r => r[0])));
  // wording
  const all = JSON.stringify(t);
  const html = [t.summary, t.needs, t.wrap].concat(steps.flatMap(s => [s.body].concat(asksOf(s).flatMap(a => [a.q, a.why, a.model]))));
  texts.push(...html.filter(Boolean));
  let tagBad = ''; for (const x of html.filter(Boolean)) for (const m of x.matchAll(/<\/?([a-z0-9]+)/gi)) if (!ALLOWED_TAGS.has(m[1].toLowerCase())) tagBad += m[1] + ' ';
  check(tagBad === '', name + 'only the allowed tags', tagBad);
  const joined = html.filter(Boolean).join(' ');
  check(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(joined) && !/\b(\x41\x49|\x61rtificial intelligence|\x43laude|\x47PT|\x43hat\x47PT|l\x61nguage model|generated)\b/i.test(joined), name + 'no emoji and nothing about how the text was written');
  check(!/\b(color|colors|center|centers|centered|normalize|normalized|analyze|artifact|artifacts|gray|magnetization|polarization|signalling|labeled|minimize|maximize|favor|behavior|program's)\b/i.test(joined.replace(/<[^>]+>/g, ' ')), name + 'Australian spelling (no US forms found)');
  check(!/\b(Siemens|Philips|Canon|Hitachi|United Imaging|FLAIR|STIR|SENSE|GRAPPA|HASTE|MPRAGE|SPACE|VISTA|BLADE|PROPELLER)\b/.test(joined), name + 'no maker, console or sequence trade names');
  check(!/\bsee chapter\b|\bchapter \d|\bfigure \d/i.test(joined), name + 'no chapter numbers or figure references');
  // questions
  steps.forEach((s, si) => asksOf(s).forEach((a, qi) => {
    const key = id + ":" + si + ":" + qi;
    if (isNum(a)) {
      nums.push({ key, a, id });
      check(typeof a.q === 'string' && a.q.length > 10 && isFinite(+a.ans) && a.tol > 0 && typeof a.unit === 'string' && typeof a.why === 'string' && a.why.length > 20, key + ' numeric question is complete (q, ans, tol, unit, why)');
      check(a.why.indexOf(String(a.ans)) >= 0 || a.why.indexOf(String(a.ans).replace('.', ',')) >= 0, key + ' the explanation quotes the stored answer', 'ans ' + a.ans);
    } else check(typeof a.q === 'string' && a.q.length > 10 && typeof a.model === 'string' && a.model.length > 60, key + ' reasoning question has a model answer');
  }));
}

// ================================================================ 2. every stored answer against the lab
console.log('\n-- numeric answers recomputed through the lab');
// pages that must be driven for a recomputed value (answers that come out of a simulation only the page runs)
async function drivePages() {
  // the page's own tile for the expected bias of the ADC fit (vial phantom, 3 T, highest b-value 3000, signal-to-noise 25), compared with the function above
  app.visit('mrphys-diffusion-adc'); await settle(8);
  await app.until(() => D.state && D.state.res, 30000);
  await input('mrphys-diffusion-bhigh', 3000);
  await app.until(() => D.state.res && D.state.res.bs[D.state.res.bs.length - 1] === 3000, 30000);
  await settle(20);
  PAGE.dwiBias = vnum('mrphys-diffusion-tile-exp');
}
if (PAGES) { await drivePages(); const f = CALC['mrpdiffusion:2:0'](); check(Math.abs(f - -PAGE.dwiBias) <= 0.5, 'mrpdiffusion:2:0 the page tile (' + PAGE.dwiBias + ' %) agrees with the function (' + (-f).toFixed(2) + ' %)'); }
const printed = [];
for (const n of nums) {
  const f = CALC[n.key];
  if (!f) { check(false, n.key + ' has a recomputation in this test'); continue; }
  let v; try { v = f(); } catch (e) { check(false, n.key + ' recomputes', String(e && e.stack || e)); continue; }
  printed.push(n.key + ' = ' + v);
  check(isFinite(v) && Math.abs(v - n.a.ans) <= n.a.tol, n.key + ' stored ' + n.a.ans + ' ' + n.a.unit + ' (tolerance ' + n.a.tol + ') against recomputed ' + (isFinite(v) ? (+v).toPrecision(5) : v));
}
for (const k of Object.keys(CALC)) if (!nums.some(n => n.key === k)) check(false, k + ' has a recomputation but no question in the practical');
if (PRINT) console.log(Object.keys(CALC).map(k => { const f = CALC[k]; try { return k + ' = ' + f(); } catch (e) { return k + ' ERROR ' + e.message; } }).join('\n'));

// ================================================================ 3. the same numbers on the lab's pages
console.log('\n-- the same numbers read off the pages');
const qaBase = async () => { app.visit('mrphys-qa-phantom'); await settle(8); await click('mrphys-qa-reset'); await qaRunPage(); return vnum('mrphys-qa-tile-snr'); };
async function qaRunPage() { const r0 = QA.page.runs; app.click('#mrphys-qa-run'); await app.until(() => QA.page.runs > r0, 60000); await settle(6); }
for (const [key, route, setup, tile, mode] of (PAGES ? PAGECHECK : [])) {
  const n = nums.find(x => x.key === key);
  if (!n || (ONLY && !new RegExp(ONLY).test(key))) continue;
  let v = await pageValue(route, setup, tile);
  if (mode === 'ratio') { const b = await qaBase(); v = v / b; }
  check(isFinite(v) && Math.abs(v - n.a.ans) <= Math.max(n.a.tol, 1e-9) + Math.abs(n.a.ans) * 0.006, key + ' on the page (' + tile + ') reads ' + v + ', stored ' + n.a.ans, 'tolerance ' + n.a.tol);
}
// the states the steps rely on
console.log('\n-- the starting states the steps describe');
EXTRA_STATE: {
  const st = (c, what, d) => check(c, what, d);
  const fid = SP.defaults('fid'), echo = SP.defaults('echo');
  st(fid.b1 === 10 && fid.tau === 0.5 && fid.tissue === 'wm' && fid.B0 === 1.5, 'spins-fid starts at white matter, 1.5 T, B1 10 uT, 0.5 ms');
  st(echo.TE === 60 && echo.t2s === 15 && echo.tissue === 'custom', 'spins-echo starts at TE 60 ms with T2* 15 ms and custom values');
  st(SP.defaults('gre').TE === 10 && SP.defaults('steady').TR === 10 && SP.defaults('steady').flip === 20, 'spins-gre starts at TE 10 ms; spins-steady at TR 10 ms and 20 degrees');
  st(F.SETUPS.tse.TR === 4000 && F.SETUPS.tse.etl === 16 && F.SETUPS.tse.esp === 10 && F.SETUPS.tse.nCentre === 1 && F.SETUPS.tse.nex === 2 && F.SETUPS.tse.tissue === 'gm', 'fast-tse starts at TR 4000, train 16, spacing 10 ms, centre echo 1, 2 averages, grey matter');
  st(F.SETUPS.epi.ppm === 1.5 && F.SETUPS.epi.esp === 0.6 && F.SETUPS.epi.R === 1 && F.SETUPS.epi.B0 === 1.5, 'fast-epi starts at 1.5 ppm, 0.6 ms, no acceleration, 1.5 T');
  st(F.KINDS.tse.ny === 256 && F.KINDS.tse.TR === 4000 && F.KINDS.tse.nex === 2 && F.KINDS.tse.etl === 16, 'fast-time starts as turbo spin echo, 256 lines, TR 4000, 2 averages, train 16', JSON.stringify(timeOpts({})).slice(0, 120));
  st(D.limit('iceWater').value === 1.10e-3 && D.LIMITS.length > 0, 'diffusion limits come from the lab table');
  st(S.limit('sarWbNormal').value === 2 && S.limit('sarWbFirst').value === 4 && S.limit('noiseCeilingA').value === 99 && S.limit('fringe05').value === 0.5 && S.limit('fringe09').value === 0.9 && S.limit('o2Danger').value === 18 && S.limit('o2Brain').value === 10, 'the safety limits the steps name are the lab values (SAR 2 and 4, ceiling 99, lines 0.5 and 0.9, oxygen 18 and 10)');
  st(S.limit('eq1Rheobase').value === 20 && S.limit('eq1Chronaxie').value === 0.36 && S.limit('gradNormalPct').value === 80, 'equation 1 and the normal-mode gradient level are the lab values');
  const cr = QA.CRITERIA;
  st(cr.geometric.limitMm === 3.0 && cr.piu.under3T.failPct === 85 && cr.piu.under3T.shouldPct === 87.5 && cr.ghosting.failAbove === 0.03 && cr.sliceThickness.failMm === 1.0 && cr.sliceThickness.shouldMm === 0.7, 'the QA criteria the steps name are the lab values (3.0 mm, 85 and 87.5 %, 0.030, 1.0 and 0.7 mm)');
  st(QA.CRITERIA.aapm.ghostingPct === 1 && QA.CRITERIA.aapm.piuMinPct === 90, 'AAPM Report 100 acceptance targets are the lab values (ghosting 1 %, PIU 90 %)');
  { const s = C.SETUPS; st(s.t1w.TR === 450 && s.t1w.TE === 12 && s.t1w.nex === 2 && s.t1w.ny === 128 && s.t1w.a === 'wm' && s.t1w.b === 'csf', 'contrast-t1w starts at TR 450, TE 12, two averages, 128 lines, comparing white matter with fluid');
    st(s.t2w.TR === 4000 && s.t2w.TE === 100 && s.t2w.nex === 1 && s.t2w.a === 'gm' && s.t2w.b === 'wm', 'contrast-t2w starts at TR 4000, TE 100, one average, comparing grey with white matter');
    st(s.flair.TR === 9000 && s.flair.TE === 100 && s.flair.nullTissue === 'csf' && s.flair.predTR === 6000, 'contrast-flair starts at TR 9000 with the fluid nulled, and the prediction asks for TR 6000');
    st(s.stir.TR === 3500 && s.stir.TE === 40 && s.stir.nullTissue === 'fat' && s.stir.a === 'fat' && s.stir.b === 'wm', 'contrast-stir starts at TR 3500, TE 40 with the fat nulled, comparing fat with white matter'); }
  {
    // statements the steps make that are not numeric answers
    const set = C.tissueSet(1.5), s1 = C.signals(set, { kind: 'se', TR: 450, TE: 12 }), s2 = C.signals(set, { kind: 'se', TR: 4000, TE: 100 });
    st(set.csf.t1 === Math.max(...Object.keys(set).map(k => set[k].t1)), 'fluid has the longest T1 of the six tissues');
    st(s1.wm > s1.gm && s1.gm > s1.csf && s1.fat === Math.max(...Object.values(s1)), 'T1 weighted (TR 450, TE 12): white matter above grey matter above fluid, and fat the brightest');
    st(s2.gm > s2.wm && s2.csf === Math.max(...Object.values(s2)), 'T2 weighted (TR 4000, TE 100): grey matter above white matter, fluid the brightest');
    st(Math.abs(C.contrastValue(s2.gm, s2.wm)) < 0.5 * C.contrastValue(s1.wm, s1.csf), 'the grey-white contrast of the T2-weighted image is less than half the white-fluid contrast of the T1-weighted one');
    st(C.scanTimeMs(4000, 128, 1) / 1000 === 512 && F.scanTime({ TR: 4000, ny: 128, nex: 2, etl: 1 }) === 1024000, 'the scan times quoted: 512 s (T2 weighted) and 1,024 s (train length 1 against 16)');
    st(Math.abs(mr.tiNull(set.csf.t1, 9000) - 2372) < 1, 'the fluid null at TR 9000 ms is 2372 ms', String(mr.tiNull(set.csf.t1, 9000)));
    st(mr.tiNull(set.wm.t1, 6000) < mr.tiNull(set.csf.t1, 6000), 'white matter has passed its own null by the fluid null time');
    const x = C.irAmbiguity(set.fat, set.wm, 3500, 40)[0];
    st(mr.ir(set.fat, 3500, x, 40) > 0 && mr.ir(set.wm, 3500, x, 40) < 0 && x > mr.tiNull(set.fat.t1, 3500) && x < mr.tiNull(set.wm.t1, 3500), 'at the crossing of fat and white matter, fat is positive and white matter still negative, fat past its null');
    // the map: contrast per unit time puts the best point at a shorter TR than the signal difference does (the claim of the contrast step, wm against fluid, spin echo)
    const seq = { kind: 'se', TR: 450, TE: 12 }, o = { trMin: 100, trMax: 6000, teMin: 5, teMax: 150, nx: 59, ny: 29 };
    const md = C.contrastMap(set, 'wm', 'csf', seq, Object.assign({ metric: 'diff' }, o)), me = C.contrastMap(set, 'wm', 'csf', seq, Object.assign({ metric: 'eff' }, o));
    st(me.best.tr < md.best.tr, 'the best TR for contrast per unit time (' + me.best.tr + ' ms) is shorter than for the signal difference (' + md.best.tr + ' ms)');
    const g16 = F.tsePsf(128, 16, 10, T2OF('gm').t2, 1);
    st(Math.abs(g16.fwhm0 - 1.2) < 0.05 && Math.abs(K.mainWidth(K.psfOf(new Float64Array(128).fill(1), 8 * 128), 128) - 1.21) < 0.01, 'the undecayed point-spread width quoted (1.2 and 1.21 pixels)');
    st(Math.abs(S.peakAxial('shielded', 'unsaturated') - 0.53) < 0.01 && Math.abs(S.contourDistance('shielded', 1.5, 0.0009).axial - 3.22) < 0.01 && Math.abs(S.axialGradient('shielded', 3, 0.61) / S.axialGradient('shielded', 1.5, 0.61) - 2) < 1e-9, 'unsaturated pull peaks near 0.53 m; the 0.9 mT line is at 3.22 m; the gradient doubles with the field');
    st(Math.abs(D.gradientForB(1000, 10, 25) - 80.3) < 0.1 && Math.abs(100 * Math.exp(-D.bValue(30, 10, 25) * T2OF('wm').adc) - 91) < 1.5, 'for b = 1000 with 10 ms pulses 80.3 mT/m is needed; white matter keeps about 91 % at the starting b');
    st(Math.abs(S.peakGradient('shielded', 1.5) - 2.45) < 0.01 && !S.implantCheck(S.CARDS[2], { B0: 1.5, gradient: S.peakGradient('shielded', 1.5), sar: 1.5, b1rms: 2 }).ok && S.implantCheck(S.CARDS[2], { B0: 1.5, gradient: S.peakGradient('shielded', 1.5), sar: 1.5, b1rms: 2 }).failing.join() === 'gradient' && S.CARDS[2].maxGradient === 2 && S.CARDS[2].maxB1rms === 2.8 && S.CARDS[2].maxSar === 2, 'card C at 1.5 T fails on the gradient alone (2.45 against 2.0 T/m)');
    st(Math.abs(S.o2Mixed(S.heliumGas(1500, 738) * 0.05, 81) - 0.1055) < 0.001 && 6 * 4.5 * 3 === 81, 'the oxygen fraction after the helium release is 10.6 %, in a room of 81 cubic metres');
    st(S.pullOverWeight && S.dbdt(200, 250) === 50 && Math.abs(S.eq1(0.2) - 56) < 1e-9 && S.leq([78, 95, 105], [5, 10, 15]) > S.leq1h([78, 95, 105], [5, 10, 15]), 'equation 1 gives 56 T/s at 0.2 ms; the protocol LAeq is above the one-hour value');
    st(Math.abs(S.sequence(S.defaultConfig()).sar / S.sequence(Object.assign(S.defaultConfig(), { B0: 1.5 })).sar - 4) < 1e-9, 'the SAR at 3 T is four times that at 1.5 T');
    st(Math.abs(qaRun({ gscale: 2 }).raw.diam.list[0] - 193.7) < 0.1 && Math.abs(qaRun({ thick: 6.5 }).raw.snr1.snr / qaRun({}).raw.snr1.snr - 6.5 / 5) < 0.03, 'a 2 % scale error reads 193.7 mm on the diameter; the single-image SNR goes with slice thickness');
    st(D.tensor(1.7, 0.4, 0.3).md > 0.79 && D.LIMITS.find(l => l.key === 'iceWater').value === 1.1e-3, 'diffusion: the tensor and the ice-water value are those of the lab');
    st(Math.abs(K.mainWidth(K.psfOf(K.pattern('full', 32), 256), 32) * 100 / 32 - 3.77) < 0.01, 'the full-sampling point-spread width over 100 mm with 32 lines is 3.77 mm');
  }
  st(mr.FAT_WATER_PPM === 3.5 && /typical/.test(mr.SOURCES.FAT_WATER_PPM), 'the fat-water shift is still the typical 3.5 ppm');
  const probe = QA.sim.defaults(1.5);
  st(probe.thick === 5 && probe.gscale === 0 && probe.shade === 0 && probe.ghost === 0 && probe.snrPct === 100, 'the QA phantom starts with no fault');
  const ph = BL.mrphys.part('qa').presets.map(p => p.id).join();
  st(ph === 'qa-phantom,qa-mystery,qa-weekly,qa-own', 'the QA set-ups are phantom, mystery, weekly and own');
}
// extra, contrast-specific checks are registered by the contrast block of CALC and PAGECHECK above

console.log('\n' + pass + ' checks passed, ' + fail + ' failed.');
if (!PRINT) console.log('Checked: nine practicals registered with valid modules; ' + nums.length + ' numeric questions recomputed through the lab; ' + (PAGES ? PAGECHECK.length + " of them also read off the lab's pages; " : 'page reads skipped (use --pages); ') + 'every go target resolved.');
console.log('Elapsed ' + ((Date.now() - T0) / 1000).toFixed(1) + ' s.');
process.exit(fail ? 1 : 0);
