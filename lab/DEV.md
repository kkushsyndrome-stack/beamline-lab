# Beamline Lab: developer contract

Beamline Lab is a single-page teaching program for radiation oncology medical physics trainees (ACPSEM TEAP in Australia
and New Zealand; ABR / AAPM pathway in North America). It is meant to be offered to training institutions, so it must
be professional, correct, and honest about its limits. It is plain JavaScript with no dependencies, assembled into one
HTML file. Many people are working on it at the same time, each in their own files. Read this whole file first.

## 1. Rules that are not negotiable

1. **Files.** Create and edit only the files your brief names as yours. Never edit `src/core.js`, `src/page.html`,
   `src/app.js`, `src/engine.js`, `build.mjs`, `tools/dom.mjs`, `tools/smoke.mjs`, `tools/files.mjs` or another person's
   file. If you need a change in a file you do not own, work around it in your own file and list the request in your
   final reply. Other files will change under you while you work: that is normal.
2. **Data.** No hospital, patient, vendor-confidential or licensed data, ever. Never open any other project's folder on
   the development machine. Numbers come from (a) this program's own Monte
   Carlo engine, (b) published, citable documents that you actually read (give the citation), or (c) physics you derive
   and check. Never write a number from memory and present it as a quotation from a document. If a value is typical
   rather than sourced, say "typical" in the text. Never invent a measurement, a citation, a page number or a result.
3. **Originality.** Do not copy code or tables from EGSnrc, Geant4, PENELOPE, pylinac, pymedphys or any other code base,
   and do not copy text from textbooks, protocols or question banks. Explain in your own words; cite the source.
4. **Names (updated 1 Dec 2026).** Named commercial machines (for example Varian TrueBeam, Halcyon; Elekta Versa HD,
   Unity) may be modelled, always as "matched to published data on <machine>", with the peer-reviewed or open sources
   cited and a visible statement that the program is not affiliated with or endorsed by the manufacturer and that the
   numbers are not the manufacturer's data. Use only published, freely citable literature and open educational sources:
   never manufacturer manuals, brochures, service documents, "representative beam data" packages or anything under
   NDA. No logos, trade dress, or imitation of a vendor's console or software screens. Architecture facts (waveguide type,
   RF source, bending magnet, MLC design) must come from published papers or textbooks and be cited.
5. **No installs, no network at run time.** Node 24 and Python (`py -3`) are available. The page must work offline from
   a file on disk: no fetch, no CDN scripts, no external images or fonts (the build embeds the fonts in src/fonts).
6. **Wording.** Plain, direct English with Australian spelling (ionisation, centre, colour). Sentence case for headings
   and buttons. Never describe how the text was produced. No emoji. Say "typical" or "approximate"
   where that is the truth. Every simulator page states its own limits in one short paragraph.
7. **Honesty in your report.** Say what you tested and what you did not. A failing check is reported as failing.
8. **Web use** (only if your brief asks for research): no personal details in any request; do not submit forms.
9. The browser is not available to you. Test in Node with the harness in section 7.

## 2. Layout, build, test

```
lab/
  src/core.js        helpers, saved state, routing, charts, simulation runner        (do not edit)
  src/engine.js      the Monte Carlo engine, globalThis.BeamEngine                   (do not edit)
  src/bench.js, panels.js, labs.js   the 2D Monte Carlo bench and its experiments
  src/linac.js, chamber.js, quiz.js, drills.js, assign.js, syllabus.js, data.js, challenges.js
  src/mods/*.js      plug-in simulators and tools, one file (or a few) per person; loaded in name order after the files above
  src/content/*.js   lessons, tutorials and reading lists; loaded after src/mods
  src/app.js         starts the program                                                (do not edit)
  bank/*.json        the question bank; every .json file here is merged into BL.BANK
  tools/             build helpers and tests; put your own tests here as tools/t_<yourname>*.mjs
```

Run everything from the `lab` folder:

- `node build.mjs` assembles `beamline-lab.html`. A file with a syntax error is left out with a warning.
- `node tools/smoke.mjs mods/yourfile.js` loads the base program plus only your plug-in file(s) and opens every page.
  `node tools/smoke.mjs` does it with everybody's files. Your file must pass the first form before you finish.
- `node tools/check_bank.mjs bank/yourfile.json` checks question files.
- `node test_engine.mjs`, `node test_lab.mjs`, `node test_levels.mjs` are the physics regression suites (slow; run them
  only if you touched the engine or the bench).
- `node tools/run_tests.mjs` runs every `tools/t_*.mjs`, the question-bank check and the smoke test, two at a time, one
  line per test. Cross-links are strict by default (a broken link fails the smoke test); `--strict` is accepted and
  changes nothing; `--loose` turns broken links into notes; `--full` adds the three physics suites and the skin check (`tools/skin_paired.mjs`, BM-SKIN-001); `--list` prints
  what would run; `--no-build` skips the `node build.mjs` the runner otherwise runs first (CI builds before it); a word without dashes filters by file name (`node tools/run_tests.mjs beams`). The runner keeps only
  the last three lines of each test: run a failing test on its own to see all of it.
- `node tools/t_release.mjs` checks that the version is the same everywhere (it is set only in `lab/VERSION`), that
  nothing loads from the network, and the release checksums. `node tools/t_benchmarks.mjs` checks the benchmark
  registry `validation/benchmarks.json`; `node tools/bench_record.mjs` is the only way to write results into it, from
  run files kept in `validation/runs/`.

Each source file is one IIFE: `(function () { 'use strict'; const BL = window.BL, h = BL.h, fmt = BL.fmt; ... })();`
A file must not do work at load time beyond registering things. Read other files' registries inside functions, never
at load, because load order between plug-ins is by file name. Never write the characters `</script` in a source file.
Keep one plug-in file under about 150 KB; split into `name.js`, `name_data.js` if larger.

## 3. Core API (`window.BL`)

- `BL.h(tag, attrs, ...kids)` makes an element. attrs: `class`, `text`, `html` (trusted, authored text only), `style`
  (a cssText string), `on: { click: fn }`, any other key is an attribute; `true` sets an empty attribute; null, undefined
  and false are skipped. Kids may be nodes, strings, arrays, or null. `BL.clear(el)`, `BL.$(id)`.
- `BL.fmt.sig(x, n)`, `.fix(x, d)`, `.int(x)`, `.pct(fraction, d)`, `.energy(MeV)`, `.count(n)`.
- `BL.store.get(key, default)`, `BL.store.set(key, value)`: saved in the browser (localStorage) as JSON. Use one key
  named after your section and keep an object in it. The page must still work when nothing is saved.
- `BL.toast(text)`, `BL.copy(text, doneMessage)`.
- `BL.css('--token')` reads a colour token (for canvas drawing); `BL.onTheme(fn)` calls fn when light/dark changes and
  returns an unsubscribe function.
- `BL.addStyle('yourid', cssText)`: your own CSS rules. Prefix every class with your section id (`.tank-…`).
- Routing: the address is `#section` or `#section-argument`. Section names are lowercase letters only; the argument is
  `[a-z0-9-]+`. Register `BL.views.yourid = { enter(root, arg) { … }, leave() { … } }`. `enter` builds the page into
  `root` (start with `h('div', { class: 'wrap' })`). `leave` must stop timers, animation frames, simulations and
  observers. `BL.go('tank-pdd6')` navigates. Add your tab with `BL.addSection(group, id, title, order)`; groups are
  `learn`, `physics`, `beamlab`, `planning`, `clinic`, `assess`, `ref`. A sub-page that should light up another tab:
  `BL.alias('tutorial', 'tutorials')`.
- Presets: every simulator accepts a preset id as its route argument and lists them, so tutorials can link to an exact
  set-up: `BL.addPresets('tank', [{ id: 'pdd6', title: '6 MV depth dose, 10 × 10' }, …])`. Opening `#tank-pdd6` must load it.
- Registries (arrays you may add to, read by views when entered): `BL.addModule(m)`, `BL.addTutorial(t)`,
  `BL.addScene(s)` (bench experiments), `BL.addAssignment(a)`, `BL.addDrill(d)`, `BL.addTopic(key, name, area)`,
  `BL.addRefs({ key: {...} })`. Lists: `BL.MODULES`, `BL.TUTORIALS`, `BL.SCENES`, `BL.ASSIGNMENTS`, `BL.DRILLS`,
  `BL.TOPICS` (`[key, name, area]`), `BL.REFS`, `BL.PRESETS`, `BL.BANK` (questions), `BL.AREAS` (`[key, name]`).
- Charts: `const c = new BL.Chart(el, { aspect: 0.5, maxH: 320, minH: 170 }); c.set(spec); c.destroy()`.
  `spec = { x: { label, name, unit, min, max, log }, y: { label, unit, min, max, log, decades }, series: [{ name,
  color: '--s1', pts: [[x, y], …], type: 'line' | 'step' | 'bars', dash: [4, 3], width, fill }], marks: [{ x, label,
  color }], legendAlways, label: 'text for screen readers', empty: 'text when there is no data' }`. One y axis only.
  Series colours are the tokens `--s1` (blue), `--s2` (orange), `--s3` (aqua), `--s4` (magenta), in that order, never
  more than four series on one chart; use a dash pattern as well when two series could be confused. Give units.
- Panels (`src/panels.js`): `BL.card(title, body, extra)` returns a card element (body: node or array);
  `BL.readout(label, value, unit)` returns a labelled number; `BL.seg(id, [[value, label], …], current, onPick)` is a
  segmented control (buttons get ids `id-value`); `BL.field(label, control, id)` wraps a control with its label.
- Monte Carlo: `BL.B` is the engine. Small jobs can call it directly:
  `const W = BL.B.createWorld(nx, ny, h_cm, { kerma, plane }); W.mat[cell] = BL.ID.water; BL.B.run(W, beams, n);`
  with `cell = iy * nx + ix`, dose in `W.edep` (MeV per cell; divide by mass). See the header of `src/engine.js` for
  the full list (materials, beams, tallies, magnetic field `W.bz`, point-source weighting `W.pt`, regions `W.reg`).
  Long jobs must not block the page: use `BL.sim.start({ W, beams, target, onDone, chunk })` and call `BL.sim.frame()`
  once per animation frame while it returns true (see `src/bench.js`), or run in slices of at most about 12 ms per frame.
  To embed the full interactive bench (canvas, tools, instruments) see how `src/chamber.js` and `src/linac.js` do it:
  `BL.bench.mount(el); BL.bench.load(scene); const off = BL.instruments(BL.bench, box, ['depth', 'profile']);` and in
  `leave`: `off(); BL.bench.unmount();`. Scene fields are listed at the top of `src/labs.js`.
  The engine is a 2D slice (uniform in z) with 3D directions: at 10 cm depth a photon strip scatters like a square of
  about 1.7 times its width with cobalt-60 and 6 MV (1.9 to 2 at 2 cm, 1.4 at 20 cm) and 1.4 to 1.6 at 18 MV (`tools/strip_square.mjs`, D-05). Coherent (Rayleigh) scattering is sampled with an approximate angular distribution (atomic form factors are not carried; the engine header gives the approximation), and there is no fluorescence. Say so where it matters.

## 4. Look and feel

**Read `DESIGN.md` first.** It holds the design language (tokens, type, spacing, motion), the three layouts (workbench
for simulators, reading for lessons, dashboard for overviews), the component catalogue of `BL.ui` (`src/ui.js`), the
stage kit for canvases, the chart options and the data-visualisation and accessibility rules. The two reference
sections are the Water tank (`src/mods/tank.js`) and Beam models (`src/mods/beamview.js`): copy their structure.

Rules that every section follows:

- Build simulators with `BL.ui.workbench({ id, eyebrow, title, purpose, presets: { view, current }, limits, about })` and
  put controls in `wb.rail` (`BL.ui.group`), the picture in `wb.stage` (`BL.ui.stage(canvas, { world, draw })`), the
  run, stop and export buttons in `wb.toolbar`, headline numbers in `wb.tiles` (`BL.ui.tile`), charts and tables in
  `wb.panels` (`BL.ui.panel`). The one-paragraph limits go in `limits`; the longer explanation in `about`.
- Colours come from tokens only (`var(--ink)` and the rest, listed in DESIGN.md section 2); on a canvas read them with
  `BL.css` and redraw on `BL.onTheme` (the stage kit and BL.Chart do it for you). The stage is dark in both themes.
  Series colours are `--s1` to `--s4` (`--s4` is now magenta, validated against blue for colour-blind readers), at most
  four on a chart; on the stage `--ss1` to `--ss4`. Colour maps: `BL.ui.colormap('dose' | 'diff' | 'diff-light' |
  'seq' | 'gray' | 'hot')`; isodose lines `BL.ui.isoColor(level)`; materials `BL.ui.mat(key)`.
- Every control has an `id` (tests use it) and a visible label; units are always shown; Monte Carlo results show their
  uncertainty or the number of histories; everything works at 375 px wide and with a keyboard; nothing animates under
  `prefers-reduced-motion` (`BL.ui.reduced()`); text is 12 px or larger (11 px only for dense tick labels).
- Text sizes scale with `--ts`: HTML text takes a type token or `calc(Npx * var(--ts))`, never a bare pixel size (DESIGN.md, Typography); canvas text is separate.
- `leave()` destroys what `enter()` made: `stage.destroy()`, `chart.destroy()`, cancelled frames, removed listeners.
- Own data: use `BL.importer` (section 4b), show `BL.importer.privacyNote()` and a "Clear my data" button, and run the
  same analysis functions as on simulated data.

Migrating an existing section (replace the left with the right; keep every id that a test or tutorial uses):

| Old | New |
|---|---|
| hand-made header (`legend`, `h2`, `p.muted`) and preset links | `BL.ui.workbench({ eyebrow, title, purpose, presets })` (chips `view-preset-id`) |
| two-column grids around a canvas (`split`, `.x-grid`) | the workbench regions `rail`, `stage`, `tiles`, `panels`, `about` |
| `BL.card` holding controls | `BL.ui.group(title, kids)` in `wb.rail` |
| `BL.card` holding results | `BL.ui.panel(title, body, { id, span: 'all' })` in `wb.panels` |
| `BL.field(label, input)` with `input num` and `input-unit` | `BL.ui.number({ id, label, unit, min, max, step })` or `BL.ui.slider({ … })` |
| `BL.seg(id, items, value, fn)` | `BL.ui.seg({ id, label, items, value, onChange })` (same button ids; `multi: true` for toggles) |
| checkbox in `label.check` | `BL.ui.toggle({ id, label, value })` (the input keeps the id; `check: true` for a tick box) |
| `select.input` built by hand | `BL.ui.select({ id, label, items, value })` (groups: `{ group, items }`) |
| `BL.readout` rows | `BL.ui.tile({ id, label, value, unit, sub, state })` in `wb.tiles` |
| `table.tbl` built by hand | `BL.ui.table({ id, columns, rows, sortable })` (`cellId` keeps cell ids) |
| `.screen` + `.screen-bar` + canvas + `.screen-foot` | `wb.stage` (already a screen) + `wb.toolbar` + `BL.ui.stage(canvas, opts)` |
| own devicePixelRatio, ResizeObserver and theme code for a canvas | `BL.ui.stage(canvas, { world, draw })` and `st.redraw()` |
| local colour ramps, marching squares, scale bars | `BL.ui.colormap`, `st.image`, `st.isolines`, `BL.ui.contour`, `st.colorBar`, `st.scaleBar` |
| ad hoc tabs | `BL.ui.tabs({ id, items, value, onChange })` (tabs `id-value`, arrow keys) |
| "How it works" card at the end | `limits` and `about` of the workbench |
| file input and paste box for own data | `BL.importer.open({ accept, columns, sample, onData })` |

The older classes in `src/page.html` keep working and now look like the new components (`wrap`, `stack`, `row`,
`grow`, `split`, `grid`, `card`, `pad`, `panel`, `well`, `callout` and its kinds, `btn` and its kinds, `seg`, `field`,
`input`, `input-unit`, `check`, `tabs`, `chip`, `bar`, `readout`, `readouts`, `kv`, `tbl`, `scroll-x`, `muted`, `dim`,
`small`, `prose`, `legend`, `screen`, `screen-bar`, `lamp`, `stage`, `screen-foot`, `hero`, `module`, `q-stem`, `opts`,
`opt`, `explain`, `steps`, `step`), so an unmigrated section still looks right; new code uses `BL.ui`.

## 4a. Pathways (roles)

The program serves three training pathways: `BL.ROLES` = romp (radiation oncology medical physics), dimp (diagnostic
imaging medical physics), hp (health physics and radiation safety). `BL.role()` is the trainee's choice (null until
chosen); `BL.setRole(role, showAll)` changes it; `BL.onRole(fn)` notifies. A section, module, tutorial or curriculum may
carry `roles: ['dimp', 'hp']`; with no `roles` it serves everyone (`BL.serves(item)` tests it). Register a section with
`BL.addSection(group, id, title, order, roles)`. Navigation groups: learn, physics, beamlab, planning, imaging (Imaging
lab), clinic (Brachytherapy), protect (Radiation protection), assess, ref. The navigation shows only sections serving the
chosen role unless the trainee turns on "show everything". Questions follow their module's roles through the topic.

## 4b. Your own data (importer)

Trainees can load their own measurements and images into many tests and see the program's analysis run on them.
The shared importer is `src/import.js` (being written now; the API below is fixed):

- `BL.importer.open({ accept: ['table', 'image', 'dose'], title, help, sample, onData(result) })` opens a dialog with a
  drop zone, a file picker and a paste box (tables), shows a preview, lets the trainee map columns and units, and calls
  `onData`. `sample()` (optional) returns synthetic data so a trainee without data can try the feature.
- `BL.importer.dropZone(el, opts)` is the inline variant; `BL.importer.parse(fileOrText, accept)` returns a Promise of a result.
- Results: `{ kind: 'table', name, columns: [{ name, unit }], rows: [[...]] }`;
  `{ kind: 'image', name, width, height, data: Float32Array (row-major), spacing: [dx, dy] in mm or null, meta }`
  (DICOM including RT Image / EPID, uncompressed TIFF 8 or 16 bit grey and 48-bit RGB with a channel choice, PNG, JPEG);
  `{ kind: 'dose', name, nx, ny, nz, spacing, origin, data: Float32Array in Gy, meta }` (DICOM RT Dose, or a 2D table).
- Privacy rules (binding): data never leaves the browser (no network calls anywhere in the program); it is kept only for
  the session unless the trainee ticks "keep on this device"; every view that holds imported data has a "clear my data"
  button; patient identifiers in DICOM files are never read into results or shown, and such files trigger a visible
  notice recommending phantom or QA data; each import panel shows `BL.importer.privacyNote()`.
- Where a section offers own-data analysis, run exactly the same analysis functions as on simulated data, show the
  trainee's result beside the expected range or tolerance, and say what the analysis assumes (units, orientation,
  normalisation).

## 5. The beam interface (`src/mods/a_beams.js`)

`BL.beams.list()`, `BL.beams.get(id)`; ids `x6`, `x6fff`, `x10`, `x10fff`, `x15`, `x18`, `x7mrl`, `co60`, `e6`, `e9`,
`e12`, `e16`, `e20`. A model gives, in water: `pdd(d, fs, ssd)` (% of axis maximum; fs = side of the square field at the
surface), `tpr(d, fs)`, `oar(x, d, fs, ssd)` (off-axis ratio at depth d; fs at the isocentre distance), `scp(fs)`,
`sc(fs)`, `sp(fs)`, `dmax(fs)`, `dose(x, y, d, { fx, fy, ssd })` in cGy per MU (1 cGy/MU at `cal`), and `quality`,
`sad`, `ssd0`, `B`, `fff`, `kind`, `name`, `machine`, `matched`, `refs`, `spectrum`. Read the header of that file. Its
numbers are being replaced by models matched to published data while you work; the interface is fixed. Always read
values through the interface at run time; never copy its numbers into your own file or into a lesson.

## 6. Content schemas

**Topic keys** (for questions and modules): atomic, photon, charged, quantities, cavity, refdos, linac, xbeam, ebeam,
proton, mrl, shield, mc, detectors, smallfield, machines, planning, algorithms, imrt, igrt, srs, special, brachy, ct,
mri, nucmed, kv, protection, qa, commissioning, safety, radbio, stats, informatics, professional, clinical.

**Update (supersedes the list above for new content):** the syllabus has 59 modules, listed with their ids in section D
of `coverage_matrix.md` in the notes folder. A question's topic `t` is the id of the module it belongs to, except for these
modules, which use an older key that already has questions: atomnuc → atomic, quantities → quantities, photons → photon,
particleint → charged, ionchambers → cavity, refdosimetry → refdos, linacprinciples → linac, photonbeams → xbeam,
electronbeams → ebeam, protonphysics → proton, mrlinac → mrl, linacshielding → shield, and the existing module
montecarlo → mc. A topic's display name and area come from its module.

**Area keys** (`BL.AREAS`): physics, dosimetry, machines, beams, planning, delivery, brachy, imaging, kv, particles,
protection, qa, radbio, professional.

**Module** (a unit of the syllabus), in `src/content/<yours>.js`:

```js
BL.addModule({ id: 'tpsalgo',                      // lowercase letters only, unique
  area: 'planning', title: 'Dose calculation algorithms', blurb: 'One sentence.',
  topics: ['algorithms'],                           // question topics shown with this module
  lo: ['5.2.1', '5.2.3'],                           // ACPSEM learning-outcome ids, exactly as in coverage_matrix.md
  teap: 'Where this sits in the TEAP framework, one sentence.', abr: 'Where it sits in the ABR/AAPM lists.',
  lesson: [['Heading', 'html'], …],                 // 6 to 12 sections of roughly 90 to 220 words each
  facts: ['short facts worth remembering', …],      // 4 to 8
  links: [['tps', 'Open the planning system']],     // routes in this program
  scenes: [], assign: [], tutorials: ['tutorialid'],
  refs: [['khan', 'the chapters on dose calculation algorithms'], ['podgorsak', 'Chapter 11'], ['mppg5a', '']] });
```

Lesson html may use `b, i, sub, sup, br, p, ul, ol, li, code` and `<table class="tbl">` for small tables. Write
equations in plain text with sub and sup (D = M N<sub>D,w</sub> k<sub>Q</sub>), define every symbol, give units, and
include at least one worked number per lesson where the topic allows. Teach the reasoning, the common mistakes and the
orders of magnitude an examiner expects, not a list of definitions.

**Reading references.** `refs` are `[key, where]`. Keys already registered are listed in `src/content/00_refs.js`. For
any other document add it in your own file: `BL.addRefs({ icru83: { cite: 'ICRU Report 83 (2010). Prescribing,
recording, and reporting photon-beam intensity-modulated radiation therapy (IMRT).', kind: 'report', free: false } })`
with a full, correct citation. `where` is free text. Give a chapter number only for the IAEA handbook (`podgorsak`),
whose chapters are: 1 Basic radiation physics; 2 Dosimetric principles, quantities and units; 3 Radiation dosimeters;
4 Radiation monitoring instruments; 5 Treatment machines for external beam radiotherapy; 6 External photon beams:
physical aspects; 7 Clinical treatment planning in external photon beam radiotherapy; 8 Electron beams: physical and
clinical aspects; 9 Calibration of photon and electron beams; 10 Acceptance tests and commissioning measurements;
11 Computerized treatment planning systems for external photon beam radiotherapy; 12 Quality assurance of external beam
radiotherapy; 13 Brachytherapy: physical and clinical aspects; 14 Basic radiobiology; 15 Special procedures and
techniques in radiotherapy; 16 Radiation protection and safety in radiotherapy. For every other book describe the
chapter by its subject ("the chapter on electron beam therapy") unless you have read its table of contents today.

**Questions**, in `bank/q_<yours>.json` (a JSON array). Ids are `<prefix>-NNN`; your brief gives your prefix.

```json
{ "id": "pl-001", "t": "planning", "lv": 2, "q": "stem", "o": ["A", "B", "C", "D"], "a": 1, "x": "explanation" }
{ "id": "pl-w01", "t": "planning", "kind": "sa", "marks": 5, "q": "written question", "points": ["one marking point per mark", "…"], "x": "model answer" }
{ "id": "pl-p01", "t": "planning", "kind": "wp", "marks": 8, "q": "calculation or reasoning problem with all data given",
  "steps": ["step 1 with the working", "step 2 …"], "ans": "final answer with unit", "x": "common mistakes (optional)" }
```

`lv`: 1 recall, 2 understanding, 3 reasoning or calculation; aim for a third each. Multiple choice: exactly four
options, one unambiguously best, plausible distractors built from real misconceptions, no "all/none of the above", the
correct answer spread evenly over positions, the explanation says why the key is right and why the tempting wrong
answers are wrong. The options have equal form: the same grammar and detail and nearly the same length, so that the right one
cannot be picked by its shape, and in a numeric item it is not in the middle more often than chance (`check_bank.mjs` gates both).
Every wrong option is the result of a named mistake; the explanation names it by what it says, never by its place, because the
options are shuffled. Written (`sa`): 3 to 8 marks, exam style ("Explain…", "Compare…", "Describe how you would…").
Worked problems (`wp`): exam-type calculations with a full solution, 2 to 12 steps, numbers carried with units; check
every number by running the arithmetic in Node or Python before you finish. Allowed tags in question text: `sub, sup,
i, b, br`. No LaTeX. All questions are original.
A worked problem may add `"num": [{ "label": "(a)", "v": "1.37", "unit": "mSv/h" }]`: one entry per numeric final answer, in the order of
`ans`; `v` is the number exactly as printed in `ans` (its quoted digits set the tolerance, 2% or one unit of the last digit), `unit` as printed.
An optional `"tol"` (absolute, in that unit) needs a `"tolWhy"`. A problem with no numeric final answer has `"num": []` and a `"numNone"` reason.
Only `num` and `numNone` may be added to an existing worked or written item; `tools/t_w2a_num.mjs` checks them and `check_bank.mjs` reports how many items have one.

**Tutorial** (a guided practical on one of the simulators), in `src/content/<yours>.js`:

```js
BL.addTutorial({ id: 'tankpdd', title: 'Measure a depth-dose curve', area: 'beams', level: 1, minutes: 25,
  summary: 'One or two sentences: what you will do and what you will learn.',
  modules: ['xbeams'], needs: 'What the trainee should know first (optional).',
  steps: [
    { h: 'Set up the tank', body: 'html: what to do and why, as you would brief a registrar in the bunker.',
      go: ['tank-pdd6', 'Open the water tank'] },                       // optional link to a preset
    { h: 'Scan', body: 'html', ask: { q: 'What depth of maximum do you measure?', ans: 1.5, tol: 0.15, unit: 'cm',
      why: 'html: the explanation shown after an answer' } },              // numeric check: tol is absolute
    { h: 'Think', body: 'html', ask: { q: 'Why does the chamber read a deeper maximum than the diode?', model: 'html model answer' } } ],
  wrap: 'html: what to take away, and what a real measurement would add.',
  refs: [['tg106', ''], ['podgorsak', 'Chapter 6']] });
```

A numeric answer must be reproducible on the simulator: state the settings, run it yourself in Node through the
simulator's own functions, and set `ans` from what you got with a tolerance that covers statistical noise.

## 7. Testing in Node

```js
// tools/t_tank.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/tank.js'] });   // base files + these plug-ins; content: 'all' adds lessons
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL;
app.visit('tank-pdd6');                 // opens the route
app.click('#tank-run');                 // dispatches a click on an element (selector or element)
app.input('#tank-depth', '10');         // sets a value and fires input + change
await app.until(() => BL.tank.state.done, 20000);   // pumps animation frames until true
console.log(app.text('#tank-dmax'));
process.exit(0);
```

`dom.mjs` is a small stand-in, not a browser: `innerHTML` is stored but not parsed (do not query for elements you made
with `html:`), canvases accept every drawing call and draw nothing but count the calls (`app.paintCount`,
`app.nonBlank`, `app.canvasReport`), every element is 960 × 540. With no option there is no `Worker` and the
simulation runner falls back to the main thread; `boot({ workers: true })` gives it a real one (a Node worker
thread). Other options: `storage: { key: text }` fills localStorage first; `storageFails: 'property' | 'methods' |
'lossy'` makes storage fail from the start (reading the property throws; the methods throw; a save is accepted and
not kept) until `app.unblockStorage()`; `observers: true`.
Supported selectors: tag, `#id`, `.class`, `[attr=value]`, descendant and child combinators. Put pure calculations in functions you expose (for example `BL.tank = { … }`) and
test those directly with known answers: analytic limits, conservation, symmetry, comparison with the Monte Carlo
engine. A test prints what it checked and exits with code 1 on failure. End every test with `process.exit(...)`.

## 8. Your final reply

At most 250 words: the files you wrote (paths), what the module does in three lines, the route and preset ids, the
checks you ran with their results (numbers), anything that failed or was not tested, values you could not verify, and
requests for changes in files you do not own. No padding.
