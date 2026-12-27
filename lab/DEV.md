# Beamline Lab: developer contract

Beamline Lab is an open, offline teaching program for medical physics trainees. The application and the pinned
Studio graphics library are built into one HTML file. This document is for a developer who adds a section, changes the interface kit
or adds a test. A *section* is one entry of the sidebar, such as the water tank. A *set-up* is a named starting state of
a section, with its own address.

`DESIGN.md` holds the look of each part and `DESIGN_3D.md` the 3D kit. The comments in `src/core.js` and `src/ui.js`
describe each function and its options.

## 1. Rules that are not negotiable

1. **Files.** Never edit a generated file by hand: `src/mods/a_meta.js`, `src/content/00_curricula*.js`, the built pages.
   A change to `src/core.js`, `src/ui.js`, `src/page.html` or `src/app.js` affects every section.
2. **Data.** No hospital, patient, vendor-confidential or licensed data, ever. Numbers come from (a) this program's own
   Monte Carlo engine, (b) published, citable documents that you actually read (give the citation), or (c) physics you
   derive and check. Never write a number from memory and present it as a quotation from a document. If a value is
   typical rather than sourced, say "typical" in the text. Never invent a measurement, a citation, a page number or a
   result.
3. **Originality.** Maintain the bundled graphics library separately with its licence and notices.
   Write the application and its teaching material here. Do not copy code or tables from any other code base,
   and do not copy text from textbooks, protocols or question banks. Explain in your own words; cite the source.
4. **Names.** Named commercial machines may be modelled, always as "matched to published data on <machine>", with the
   peer-reviewed or open sources cited and a visible statement that the program is not affiliated with or endorsed by
   the manufacturer and that the numbers are not the manufacturer's data. Use only published, freely citable literature
   and open educational sources: never manufacturer manuals, brochures, service documents, "representative beam data"
   packages or anything under NDA. No logos, trade dress, or imitation of a vendor's console or software screens.
   Architecture facts (waveguide type, RF source, bending magnet, MLC design) must come from published papers or
   textbooks and be cited.
5. **No installs, no network at run time.** The page must work offline from a file on disk: no fetch, no CDN scripts, no
   external images or fonts (the build embeds the fonts in `src/fonts`).
6. **Wording.** Plain, direct English with Australian spelling (ionisation, centre, colour). Sentence case for headings
   and buttons. No emoji. Say "typical" or "approximate" where that is the
   truth. Every simulator page states its own limits in one short paragraph.
7. **Honesty.** Say what you tested and what you did not. A failing check is reported as failing.

## 2. Layout, build, test

```
lab/
  VERSION               the version, set only here
  src/page.html         the shell: top bar, sidebar, main area, bottom bar; the boot frame and the pre-paint script
  src/styles/*.css      the style sheet, joined in name order; 00-tokens.css first, 94-motion.css last
  src/engine.js         the Monte Carlo engine, globalThis.BeamEngine
  src/core.js           helpers, store, routing, missions, charts, simulation runner
  src/ui.js             the interface kit, BL.ui
  src/gl.js, gl_scene.js   the 3D kit
  src/studio.js         offline Studio loading, lighting and shared room finishes
  vendor/studio/        pinned Babylon.js bundle, notices, licence and rebuild recipe
  src/import.js         the importer for a trainee's own data
  src/bench.js, panels.js, labs.js   the 2D Monte Carlo bench and its experiments
  src/syllabus.js       Home and the lesson page
  src/linac.js, chamber.js, quiz.js ...   the older sections
  src/mods/*.js         sections and shell parts, loaded in name order after the files above
  src/content/*.js      lessons, tutorials, reading lists and the figures of lessons (f_*.js); loaded after src/mods
  src/app.js            starts the program; loaded last
  bank/*.json           the question bank, merged into BL.BANK
  validation/           benchmark results; tools/  build helpers and tests
```

`tools/files.mjs` holds the load order: the base files it names, then `src/mods`, then `src/content`, then `app.js`.
Run everything from `lab`. The automatic checks use Node 24.

- `node build.mjs` writes `beamline-lab.html`, `preview.html` and `Beamline-Lab-desktop.html`, or puts them in the
  folder named by `BL_OUT`. A file that fails at load is listed in `BL.loadErrors` and the others still run. A file that
  does not parse is left out and the build exits with code 1.
- `node tools/t_release.mjs` checks that the version is the same everywhere and that nothing loads from the network.
- `node tools/bench_record.mjs` is the only way to write results into `validation/benchmarks.json`, from run files in
  `validation/runs/`. `node tools/t_benchmarks.mjs` checks them.
- `node tools/make_meta.mjs` writes `src/mods/a_meta.js` from `tools/meta/sections.json` and `tools/meta/glyphs.json`.

Each source file is one IIFE: `(function () {'use strict'; const BL = window.BL, h = BL.h; ...})();`. At load it only
registers things; read other files' registries inside functions. Never write the characters `</script` in a source file:
the build stops. Keep a new plug-in file under about 150 KB, or split it into `name.js` and `name_data.js`; several
older files are above that.

**Styles.** Tokens are declared only in `00-tokens.css`, colours in hex stand only there, and every transition and
keyframe stands in `94-motion.css`. `tools/t_v4_cascade.mjs` enforces this, with a list of exceptions, and pins the
token file by its sha256. A deliberate change to a token changes that value in the test. The style that scripts inject
(`BL.addStyle`, inline `<style>`) is held to the same rule for keyframes and duration literals, with a list that may only
shrink. Every text size is a type token or `calc(Npx * var(--ts))`: `tools/t_v4_type.mjs` fails on a bare pixel size.

## 3. Core API (`window.BL`)

**Helpers.** `BL.h(tag, attrs, ...kids)` makes an element. In `attrs`: `class`, `text`, `html` (trusted, authored text
only), `style` (a string), `on: {click: fn}`; any other key is an attribute; `true` sets an empty attribute; null,
undefined and false are skipped. Also `BL.clear(el)`, `BL.$(id)`, `BL.fmt.sig(x, n)`, `.fix(x, d)`, `.int(x)`,
`.pct(fraction, d)`, `.energy(MeV)`, `.count(n)`, `BL.toast(text, {kind, action, ms})`, `BL.copy(text, doneMessage)`,
`BL.save(filename, data, mime)`, `BL.addStyle(id, css)` (prefix each class with the section id). A message has a kind:
`done`, `note` (the default) or `problem`. Give an error to `BL.toast` as it is, `BL.toast(e)`: it is then shown and said
as a problem, and it stays until it is dismissed.

**Theme.** `BL.css('--token')` reads a token for canvas drawing. `BL.onTheme(fn)` calls `fn` when a display setting
changes what is drawn, and returns the function that stops it.

**The store.** `BL.store.get(key, default)` and `BL.store.set(key, value, id)` keep JSON in the browser
(`localStorage`). Keep one object under a key named after your section. The page must still work when nothing is saved.

*Two windows.* The trainee may open the program in two windows. `set(key, value)` says that the whole entry is new. A
record that holds one item for each tutorial, assignment or lesson must not be saved that way: the window would write
back what it read when the page was drawn, and lose what the other window saved meanwhile. Read the record again at each
save, change one item, and name it:

```js
const rec = BL.store.get('tutorials', {}), n = Object.assign({}, rec);
n[id] = state;                              // or: delete n[id]
BL.store.set('tutorials', n, id);           // only n[id] goes over what the other window stored
```

`id` may be a list of ids when two items change at once. The store joins `modules` and `visits` itself (the larger
mark, the longer stay). An erase in one window stays an erase. A saved state from a newer program is kept as it is, and
the page runs from it in memory. `BL.store.ok()` and `BL.store.newer()` say what happened.

**Routing.** The address is `#section` or `#section-argument`. A section name has lower-case letters only; an argument
has `a-z`, `0-9` and hyphens. Register a view:

`BL.views.yourid = {enter(root, arg) {...}, leave() {...}}`

On a page change the program calls the old view's `leave()`, empties the page, runs the old page's `ui.onLeave`
callbacks, drops its keys and layers, then calls `enter`.

| Call | What it does |
|---|---|
| `BL.go('tank-pdd6')` | opens a page, or builds the open one again |
| `BL.link(route, name)` | changes the address in place, without entering the view again: for a tab the page has changed itself |
| `BL.setTitle(text)` | names the page's state in the window title and breadcrumb |
| `BL.unknownArg(name, arg, what)` | says under the heading that the set-up (or view, area, curriculum) is not known |
| `BL.route()`, `BL.navKind()` | `{name, arg}`; `'load'`, `'push'` or `'back'` |

*Keeping the place.* A new page opens at the top with the focus on its `h1`. Back and Forward restore the scroll
position and the focus, and so does a reload. A change of set-up keeps the focus on the control used, found by its `id`:
ids must be stable. When a page builds its dock or itself again, the kit gives the focus to the same control of the new
build.

**A page that is left takes everything with it.** The parts of the kit (stages, charts, 3D views, panes, the workbench)
end by themselves with the page. What a page starts or subscribes to on its own is its own to end, in `leave()` or by
handing the removal to `ui.onLeave(off)`: timers, animation frames, workers, simulations (`BL.sim.stop()`), listeners on
`document` and `window`, observers, and every call that gives back an `off`, such as `BL.onTheme`, `BL.missions.on` and
`ui.onTier`.

- `ui.onLeave(fn)` runs `fn` once when the page is left, and returns a function that cancels it.
- `ui.joinUnits(text)` (also `BL.noBreak`) puts a no-break space between a number and its unit. The kit does it for its own
  words; use it for a sentence you draw or set yourself. `app.text()` of the stand-in page reads it as a plain space.
- `ui.onSize(el, fn)` calls `fn` when `el` changes size, until the page is left. It returns the observer, whose
  `disconnect()` ends it at once, or null where the browser has no observer. Use it in place of `new ResizeObserver`.

One forgotten subscription keeps the whole page in memory at every visit; `tools/t_v4_memory.mjs` finds it.

**Sections and set-ups.** `BL.addSection(group, id, title, order, roles)`; the groups are learn, physics, beamlab,
planning, imaging, clinic, protect, assess and ref. `BL.addPresets('tank', [{id: 'pdd6', title: '...'}])` lists the
set-ups; opening `#tank-pdd6` must load that one. `BL.meta(id)` gives the facts of a section, such as its shown name.

**Registries:** `BL.addModule`, `addTutorial`, `addScene` (bench experiments), `addAssignment`, `addDrill`,
`addMission`, `addTopic(key, name, area)`, `addRefs({key: {...}})`. Each has a list, such as `BL.MODULES`.
`BL.related(id)` turns the links of the lessons and the steps of the tutorials the other way round: for a section, a
set-up or a lesson it gives `{lessons, tutorials, questions, labs}`. The Learn button of a lab reads it.

**Charts.** `const c = new BL.Chart(el, {aspect, maxH, minH, plate, label}); c.set(spec); c.destroy();` with

```
spec = { x: { label, name, unit, min, max, log, whole }, y: { ..., decades, whole },
  series: [{ name, color: '--s1', pts: [[x, y], ...], type: 'line' | 'step' | 'bars', dash, fill, band, markers }],
  marks: [{ x, label, color }], legendAlways, label, empty, file, diff }
```

`label` is the text for screen readers, `empty` the text with no data, `diff` a second panel below. Use at most four
series, coloured `--s1` to `--s4` in that order. Give units: the chart writes an axis as the quantity first and the unit in brackets ("Depth in water (cm)"). `whole: true`
puts the ticks of an axis that counts at whole numbers only. Lines that share a dash take different markers by
themselves. `plate: true` draws a still plot without tools, as the figures of the lessons do. A chart reports its
crosshair with `chart.onCursor(fn)`, and `chart.cursorTo(x)` and `chart.clearCursor()` move it.

**Monte Carlo.** `BL.B` is the engine; the header of `src/engine.js` lists it. The dose follows from `W.edep`, in MeV
per cell.

```js
const W = BL.B.createWorld(nx, ny, h_cm, { kerma, plane });
W.mat[iy * nx + ix] = BL.ID.water;
BL.B.run(W, beams, n);
```

A long job must not block the page. Use `BL.sim.start({W, beams, target, onDone})` and call `BL.sim.frame()` once per
animation frame while it returns true, or use `wb.run` (section 4). A page can also embed the full bench:

```js
BL.bench.mount(el, { toolbar, footHost, wb }); BL.bench.load(scene);
const off = BL.instruments(BL.bench, box, ['depth', 'profile']);      // in leave: off(); BL.bench.unmount();
```

The engine is a 2D slice (uniform in z) with 3D directions. A long strip field does not scatter like a square of twice its
width: at 10 cm depth a strip of 2 to 20 cm wide scatters like a square of 1.9 to 1.4 times its width with cobalt-60 and 6 MV,
and 1.4 to 1.6 times with 18 MV, and more at 20 cm depth (`validation/benchmarks.json`, BM-GEOM-001). The planning system uses the beam-specific strip-to-square table at 10 cm depth (D-21), with its stated depth and narrow-field limitations. Coherent scattering has an approximate angular distribution, and there is no fluorescence. The Data and
validation pages say with what the engine was compared and how wide the agreement is; they read one register, so the two
cannot differ.

## 4. The frame

Every section stands on one of three frames, so that each opens on its picture or its answer.

| Frame | For | Call |
|---|---|---|
| workbench | the 31 labs, every simulator | `BL.ui.workbench(o)`, below |
| reference page | Study plan, Tutorials, Curriculum map, Library, Questions, Missions, Assignments, Data, About, Validation, Search | `BL.ui.page({ id, section, purpose, glyph, tabs, title, eyebrow, actions })` -> `{ root, head, body, tabs, panel }` |
| reading | a lesson (the reading frame); a tutorial step or an assignment sheet (the plain form) | `BL.ui.reading({ id, eyebrow, title, lead })`; for a lesson also `BL.syllabus.readingFrame(rd, o)` |

`ui.page` makes the head of the workbench without a switcher or a stage: the area name, the section's glyph, the `h1`
from `BL.meta(section)`, the purpose on one line with "Show more", and the tabs as the last line. Content goes in
`panel` (with tabs) or in `body`. For `ui.reading` append `.root`; the Contents bar, the outline and the reading line
come from `buildContents()`, `setSpine(items)` and `setProgress`. `readingFrame` is described at its definition in
`src/syllabus.js`.

### The workbench

The workbench has a head with the set-up switcher and the Learn button, a toolbar, a picture area (the stage), a
read-out strip, a control panel (the dock) and analysis panels.

Options: `id`, `section` (when it differs from `id`), `eyebrow`, `title`, `purpose`,
`presets: {view, current, items, restores, state}`, `actions` (nodes in the head), `railTitle`, `stageTitle`,
`stage: 'screen' | 'surface'`, `limits`, `about`, `aboutTitle`, `aboutMore`, `aboutOpen`, `missions` (false leaves them
out), `railSide`, `mark: false` (leaves out the line "Teaching model. Not for clinical use."). `limits` is one short
paragraph.

**What a page must give the frame.** The kit does the head, the budget of the stage, the toolbar's fold, the run state,
the guide strip, the Controls sheet on a phone, the full window and "Reset set-up". It can do them only if the page:

| The page gives | So that the frame can |
|---|---|
| `id` equal to a section in `tools/meta/sections.json`, or `section` | take the `h1`, the glyph, the area name and the blurb from `BL.meta`; a different `title` becomes a subtitle |
| `presets: {view, current}` and `BL.addPresets(view, list)` | show the switcher ("3 of 7"), step with `[` and `]`, and offer "Reset set-up" |
| every control of the dock in `wb.rail`, with a fixed `id` | keep the focus on the same control when the dock is built again, and record the set-up's values |
| one primary button in `wb.toolbar` (or `wb.primary(b)`) | mark the run, serve Run on the phone's bottom bar and Ctrl+Enter |
| the picture in `wb.stage` through `ui.stage`, `ui.stage.svg`, `ui.stage.image`, `BL.Chart`, `BL.gl.view` or `wb.panes` | fit `--stage-h`; a fixed height breaks the first-view rule |
| the read-outs through `wb.strip.set([tiles])` | land them after a run and say the result once |
| `limits` | show the paragraph under the analysis |
| `wb.setup(arg, apply)` | apply a set-up once, never on Back |
| the end of what it started, in `leave()` or `ui.onLeave` | leave nothing in memory |

`Object.keys(wb)` gives sixteen names, which `tools/t_v4_kit.mjs` pins: `root`, `head`, `rail`, `railEl`, `stage`,
`stageEl`, `toolbar`, `tiles`, `panels`, `about`, `aboutEl`, `chips`, `setRail`, `dock`, `hint`, `under`. The other
members of the object are not enumerable.

| Slot | What goes in it |
|---|---|
| `wb.root` | append this first |
| `wb.rail` | the dock: controls in `ui.group` |
| `wb.stage`, `wb.stageEl` | the body of the stage, which takes the picture; the whole stage |
| `wb.toolbar` | run, stop, export and view buttons |
| `wb.strip.set([tiles], {lead})`, `wb.tiles` | headline numbers, as `ui.tile`; the node that holds them |
| `wb.panels` | charts and tables, as `ui.panel` |
| `wb.under`, `wb.wide`, `wb.about` | under the stage; full width below the panels; the explanation |
| `wb.guide`, `wb.learn`, `wb.expand` | the slots of the guide strip, the Learn button and the full-window button |

| Call | What it does |
|---|---|
| `wb.run(label, job, {stop, by, text})` | runs `job` with the run line, the lamp and the announcements. A job with no parameter runs once; returning `false` ends it without "Done". `job(ms)` runs in slices of 12 ms a frame and returns a fraction, or `true` when done |
| `wb.busy(on, {label, value, max, text, stop, by, done, say})` | the same for a run you drive yourself; call it again to move the run line |
| `wb.primary(b)` | gives or sets the main action (default: the first primary button) |
| `wb.setup(arg, apply)` | applies a set-up once when it is opened; returns true when it applied |
| `wb.changed()` | the trainee changed the set-up where no kit control shows it |
| `wb.trace({chart, datum})` | adds the Trace button, a keyboard cursor on the curve; `null` removes it |
| `wb.panes([{id, title, el, min, onShow, destroy}])` | several pictures in one stage: side by side where each gets `min` px (400), otherwise one at a time with a switch in the toolbar |
| `wb.status(textOrNode, {chip: {text, kind}})`, `wb.words(text, {say})` | the line under the stage; a sentence under the strip |
| `wb.topics(tabs)`, `wb.predictSlot(el)`, `wb.notice(el)` | tabs in the head; a prediction; the named-machine line |
| `wb.own(node)`, `wb.clearOwn()`, `wb.reset()` | adds a tool for one part of a section; removes those tools; also empties the strip, words, panes and trace |

The page is marked `html[data-page="simulator"]` while it is open. The event `bl:workbench` is sent once the page has
mounted its tools, when the primary button changes, at each change of busy, and when the page is left.

**Toolbar.** Append each button straight to `wb.toolbar`, never in a wrapper. The kit keeps its own group last (More,
Missions, Trace, Full window). The row is one Tab stop with arrow keys, unless it holds a choice group, tabs, a select,
a slider or a box: then each tool is a Tab stop. When narrow it folds buttons into More, then drops words. A tool whose
word changes while it stands uses `b.setLabel(word, icon)`, so its picture and its tooltip change with it.

**The run.** During a run the primary button, or the button given as `by`, is marked `aria-disabled`, never `disabled`.
The mark does not stop a press, and `wb.run` does not refuse a second run. For a job in slices the button's own handler
must therefore ignore the press: `if (b.getAttribute('aria-disabled') === 'true') return;`. With `stop: true` no button
is marked. Let the primary serve as Stop then: its handler ends the run with `wb.busy(false, {done: false})`. At the end
the kit announces up to three read-outs, so the page must not announce the result as well.

**Height.** `--stage-h` is the height a picture may have in the window. `ui.stage`, `BL.Chart` and `BL.gl.view` obey it.
A picture that you size yourself asks `ui.stage.fit(el, want, {minH, maxH})` for its height (`ui.stage.cap(el)` is the
room in pixels) and draws again on the document event `bl:stagebudget`.

**Set-ups, "changed" and "Reset set-up".** `wb.setup` does not apply the set-up on Back, or twice for one history entry,
so a trainee's changes survive. The section must therefore keep its controls in the store. When a set-up opens, and
again at the first press or key, the kit records the value of every kit control in the dock by its id. A value that then
differs marks the set-up as changed (the word "changed" in the switcher). "Reset set-up" opens the route again and puts
each control back with `set(value, true)`, so the page hears the change. What the page needs to do:

- Give `presets.current` and kit controls in `wb.rail` with fixed ids.
- A control of your own joins with `ui.valued(el, get, put)`: it gets `value`, `set(v, fire)` and `onChange(fn)`, and is
  recorded like a kit control.
- A page whose dock shows only a part of its set-up (one beam of a plan, the boxes of one tab) passes
  `presets.state`: a function that returns the whole state of the page as one string, without what is only looked at or
  calculated. The mark then follows that string alone. It is asked at every key and press, so it must be quick, and the
  same set-up must give the same string.
- A page that puts everything back by itself whenever a set-up opens passes `presets.restores: true`. Reset then always
  shows, also after a reload and Back.
- `wb.changed()` is for the case where no control shows the change: the mark stays until the set-up is applied again.
- What does not mark the set-up: a value the page moves by itself (an arc that plays), a guess in a prediction box, an
  open help text, a number that is being typed. A number marks the set-up when it is entered.
- A page that opens its set-ups in place gives `presets.onPick` and still calls `wb.setup`.

**Missions.** A mission is a short goal with up to three stars:
`BL.addMission({id, section, title, goal, level, roles, preset, steps, hint, learn, stars})`. The section reports with
`BL.missions.step(id, index)`, `.progress(id, fraction, note)` and `.complete(id, {stars, value, unit, note})`. These
work only while the mission is active and the trainee has acted since its start. A tutorial step that sends the trainee
to a lab uses the guide strip through `ui.guide.set({lab, title, n, of, body, action})`; `ui.guide.clear()` ends it.

**Names the bench and its 3D parts rely on.** `src/bench.js`, `src/labs.js` and `src/mods/visual*.js` use the names
below directly. They must never be renamed or change their meaning. Search those files too before you change the kit.

- Workbench: `root`, `rail`, `stage`, `stageEl`, `toolbar`, `tiles`, `panels`, `busy`, `status`, and
  `ui.workbenchNow().wb`.
- Kit: `button` (with `setLabel` and `setPressed`), `seg`, `select`, `group` (with `body`), `tile` (with `update`),
  `panel`, `modal`, `stage`, `icon`, `announce`, `px`, `loop`, `reduced`, `motionPaused`, `onMotion`, `isoColor`,
  `colormap`, `keys.describe`, and `benchInspection` from `src/mods/bench_inspection.js`.
- Stage: `text`, `textWidth`, `toScreen`, `toWorld`, `axis`, `grid`, `scaleBar`, `colorBar`, `tools`.
- Core: the helpers of section 3, `BL.sim`, `BL.B`, `BL.G`, `BL.ID`, `BL.SCENES`, `BL.gl.supported`, `BL.s2` and
  `BL.calmL2`.
- Markup: `.wb-toolbar`, `.wb-head-actions`, `.wb-stage-foot`, `.wb-status`, `.wb-slot`, `.lamp`, `.sep`, `.vr`, `.body`
  inside a panel, `.ui-modal-head`, `.ui-modal-body`, and `#bench-run` as a direct child of the toolbar.
- Tokens: the `--screen` family, `--lamp`, `--ts`, `--t-s`, `--t-xs`, `--ink-3`, `--r`, `--focus`, `--focus-w`,
  `--focus-off` and the three font tokens.

`tools/t_v4_kit.mjs` also pins `bench.js` and `labs.js` by sha256. A deliberate change updates those values.

### The parts of the kit

All are members of `BL.ui`. A control that holds a value has `value`, `set(v, fire)` and `onChange(fn)`, and takes
`help` and `hint`. The table gives the main options only.

Most calls return the element to append. `choice`, `chain`, `predict`, `stage.svg` and `imagePane` return an object:
append its `.el`. `modal`, `menu` and `sheet` do too, but put themselves in the page when they open. For `page` and
`reading`, append `.root`. `stage` and `stage.image` return a handle on the canvas or box you pass.

| Part | Call and result |
|---|---|
| Button | `button({id, label, icon, kind, size, title, onClick})`; kinds primary, quiet, danger, ghost. A button whose word changes while it stands changes its picture with it: `b.setLabel('Pause', 'pause')` |
| Slider, number | `slider({id, label, min, max, step, value, unit, onChange})`; the box has the id. `number` takes the same; `stepper` adds minus and plus. A number box reads a decimal comma and spaces between thousands |
| Choice | `seg({id, label, items: [[value, label]], value, multi, onChange})`, a row of buttons `id-value`; `select`, a list with the same options, where `{group, items}` makes groups |
| Switch | `toggle({id, label, value, onChange})`; `check: true` for a tick box |
| Answers | `choice({id, label, options: [{id, body, key}], check, onPick})` -> `mark(correct, picked)`, `reset()` |
| Menu, tabs | `menu(button, {id, label, items})`; `tabs({id, items, value, label, panel, onChange})`; tabs `id-value` |
| Tile | `tile({id, label, value, unit, sub, state})` -> `update({value})`; states good, warn, bad |
| Table | `table({id, columns, rows, caption, sortable})` -> `setRows(rows)`; `ui.tidyTables()` names every table and every control in a cell by its row and column |
| Containers | `panel(title, body, {id, span: 'all'})`, `group(title, kids, {id, collapsible})`, `disclosure(summary, body)` |
| Text | `callout(kind, body)`, `badge(text, state)`, `help(text)`, `hint(text)`, `icon(name)` |
| Stage | `stage(canvas, {world, aspect, pan, zoom, label, describe, draw(ctx, S), onPointer, onKey})` -> `redraw()`, `toScreen`, `toWorld`, `destroy()`, and the drawing helpers `text`, `arrow`, `dim`, `axis`, `scaleBar`, `colorBar`, `image`, `isolines`; also `tools(prefix)`, the zoom buttons, and `loop(fn)`, an animation |
| SVG drawing | `stage.svg(svg, {id, label, describe, draw})` -> `redraw()`, `destroy()` |
| Image | `stage.image(host, {image: {v, nx, ny, dx, dy}, unit, map, W, L})` -> `set`, `setWindow`, `destroy()`; `imagePane(o)`, the same with a title band, goes straight into `wb.panes` |
| Colour | `colormap(name)`: dose, diff, diff-light, seq, gray, hot; `isoColor(level)`, `mat(key)`, `contour(grid, level)` |
| Chain | `chain({id, label, factors, result, unknown, onCheck})` -> `set`, `check`, `reset` |
| Prediction | `predict({id, prompt, unit, tolerance})` -> `reveal(actual)`, `reset()`, `value()`; `predictMark(chart, {x, y})` |
| Dialog | `modal({id, title, body, actions, onClose})` -> `open()`, `close()`; `sheet` is not modal |
| Item card | `item({glyph, title, meta, state, density, href})`; densities row, card, feature |
| Layers, speech | `layers.push(el, {close, kind})` -> its removal; Escape closes the innermost; `announce(text)`; `announceResults(text)` for a result that someone is waiting for |
| Sheets, menus | `closeSheets()` closes Display and access and a lab's controls sheet on a phone (below 768 px), and does nothing on a wider window; `pathwayClose()` closes the pathway menu. Whatever opens next calls them, so that one sheet shows at a time |
| Search, tour | `palette.addSource(fn)`, `palette.addAction(o)` and `palette.setPreview(fn)` add to the search; `tour.start()` and `tour.end()` begin and end the first-run tour |
| Toolbars, equations, rewards | `foldBar(el)` folds a toolbar outside a workbench; `equation(html, {label})` sets an equation; `celebrate(el, 'small' or 'big')` |
| Focus | `arrive(heading, sentence)` after a change in place; `keepFocus(fn)` round a rebuild; `roving(host, selector)` for one Tab stop |
| Frames, width | `loop(fn, {host, busy})` rests when out of view, hidden or paused; `inView(el, cb)`; `onLeave(fn)` runs when the page is left; `onSize(el, fn)` tells of a new size until then; `tier()`: compact, medium, expanded, wide, ultra; `onTier(fn)` |
| Phone | `tabbar` (the bottom bar), `actionbar(el)` (a page's own bar), `controlsSheet` (open, close, fold, taller) |
| Full window | `fullWindow(on)` opens or leaves it; `fullWindow.dock(on)` its Controls panel |
| Display | `display.refresh()` puts the stored display settings on the page again after an import |
| 3D view | `BL.gl.view(box, options)`; null without WebGL 2, so give a 2D picture or `BL.gl.note(text)` |
| Trace | `BL.trace(t)`, `BL.trace.clear(root)`, `BL.trace.now()`; a lab uses `wb.trace` |

The stage is dark in both themes; draw with `--screen-ink`, `--screen-dim` and `--ss1` to `--ss4`. Every control
has an id and a visible label. A Monte Carlo result shows its uncertainty or number of histories.

### 4a. Pathways (roles)

`BL.ROLES` holds three pathways: romp (radiation oncology), dimp (diagnostic imaging), hp (health physics). `BL.role()`
is the trainee's choice, or null; `BL.onRole(fn)` hears a change. A section, module, tutorial or mission may carry
`roles: ['dimp', 'hp']`; without `roles` it serves everyone. `BL.serves(item)` tests it.

### 4b. A trainee's own data (importer)

`src/import.js` reads tables, images and dose planes; its header lists every call.

- `BL.importer.open({accept: ['table', 'image', 'dose'], title, help, sample, columns, onData(result)})` opens a dialog.
  `BL.importer.dropZone(el, opts)` is the inline form. `BL.importer.parse(fileOrText, accept)` returns a Promise.
- A result is `{kind, name, meta, ...}`: a table has columns and rows; an image has `data` and `spacing` in mm (or
  null); a dose plane or volume has `data` in Gy.

Privacy rules (binding): data never leaves the browser. It is kept only for the session unless the trainee ticks "keep
on this device". Every view that holds imported data has a clear button (`BL.importer.clearButton`) and shows
`BL.importer.privacyNote()`. Patient identifiers in DICOM files are never read into results or shown. Run the same
analysis functions on imported data as on simulated data, and say what the analysis assumes.

### 4c. Keys

`ui.keys.add({id, keys, label, where, when, run, global})` registers a shortcut and returns its removal, or null when
the key is taken. A page's keys go when it is left, unless `global` is true. A single key does nothing while the trainee
types, in a dialog, or when single-key shortcuts are off. `ui.keys.describe` lists a key that a part handles itself.

Taken keys: `Ctrl+K` and `/` (search), `?` (the list of keys), `Escape` (close the innermost layer), `Ctrl+Enter` (the
main action; it first commits a box that is being typed in), `[` and `]` (previous and next set-up), `t` (Trace), `f`
(full window), `r` (next part of the page), `g` then `h`, `l` or `c` (Home, All labs, Continue), `\` (fold the sidebar)
and `.` (pin the section).

### 4d. Display settings

"Display and access" (`src/mods/display.js`) writes each setting to the store and to an attribute of `html`.

| Setting | Attribute | How a section follows it |
|---|---|---|
| Theme, contrast | `data-theme`, `data-contrast` | tokens; on a canvas `BL.css` and `BL.onTheme` |
| Text size | `data-text` | a type token or `calc(Npx * var(--ts))`; on a canvas `ui.px(n)`; never under 12 px |
| Spacing, control size | `data-space`, `data-size` | the tokens `--lh`, `--row`, `--hit` |
| Motion, pause | `data-motion`, `data-motion-paused` | `ui.reduced()`, `ui.motionPaused()`, `ui.onMotion(fn)`, `ui.loop` |
| Chart marks, colour map | `data-marks`, `data-map` | `BL.Chart` and `ui.colormap` do it |

The kit's stages and `BL.Chart` follow these by themselves. The Motion setting has the store key `motion`; the motion
and margins lab keeps its numbers under `motionLab`.

### 4e. A new section, step by step

1. Write `src/mods/<id>.js` as below. Put the calculation in functions that a test can call.
2. Add a record to `tools/meta/sections.json`, in sidebar order: `id`, `group`, `title` (as in `BL.addSection`), `short`
   (at most 16 characters), `kind`, `blurb` (one sentence, at most 110 characters), `keywords` (three or more), `setups`
   and `missions` (their numbers) and `has3d`. Add its glyph to `tools/meta/glyphs.json`.
3. Raise the pinned counts, then run `node tools/make_meta.mjs`. The 43 sections (Home is one of them) are counted in
   `tools/make_meta.mjs` and in the tests `t_v4_meta` and `t_v4_nav`. All labs shows 42, and `t_v4_labs` and `t_v4_home`
   count those. `t_v4_labs` also counts the 31 sections with set-ups and all 482 set-ups. A source that calls `BL.gl` joins the map `OWNER` in `t_v4_meta`, which counts five
   sections with a 3D view.
4. Add its line to the first-paint table in `src/page.html`: `id: [area number, 'Title', 1]`, where 1 marks a
   workbench page.
5. For a simulator, add its id to `LABS` in `tools/t_v4_fold.mjs`, and a file `tools/v4_fold_known/<id>.json` with
   `{"section": "<id>", "known": []}`.
6. Write `tools/t_<id>.mjs` (section 7). Run `t_v4_palette` and `t_calm2_search` too: a new title or keyword can change
   a pinned search.

This example runs after step 1 alone, without a glyph. It is for reading: kept under this title, it changes the pinned
search for "inverse square".

```js
// The inverse square law: a point source and a detector on its axis.
(function () {
  'use strict';
  const BL = window.BL, h = BL.h;
  const rate = d => 100 * (100 / d) ** 2;                    // % of the dose rate at 100 cm
  const PRE = [{ id: 'near', title: 'Detector at 50 cm', d: 50 }, { id: 'far', title: 'Detector at 200 cm', d: 200 }];
  BL.invsq = { rate: rate };
  BL.addSection('physics', 'invsq', 'Inverse square law', 95, ['romp', 'dimp', 'hp']);
  BL.addPresets('invsq', PRE);
  let chart = null;
  BL.views.invsq = {
    enter(root, arg) {
      const ui = BL.ui, pre = PRE.find(p => p.id === arg) || null, saved = BL.store.get('invsq', {}), pts = [];
      const wb = ui.workbench({ id: 'invsq', eyebrow: 'Physics lab', title: 'Inverse square law',
        purpose: 'Move a detector away from a point source and measure how the dose rate falls.',
        presets: { view: 'invsq', current: pre ? pre.id : null },
        limits: 'A point source in a vacuum: no attenuation, no scatter and no detector size.' });
      root.appendChild(wb.root);
      const dist = ui.slider({ id: 'invsq-d', label: 'Distance', min: 20, max: 300, step: 1, value: saved.d || 100,
        unit: 'cm', onChange: v => BL.store.set('invsq', { d: v }) });
      wb.rail.appendChild(ui.group('Detector', [dist], { id: 'invsq-detector' }));
      wb.toolbar.appendChild(ui.button({ id: 'invsq-run', label: 'Measure', icon: 'play', kind: 'primary',
        onClick: () => wb.run('Measurement', measure) }));
      const tile = ui.tile({ id: 'invsq-rate', label: 'Dose rate', unit: '%', sub: '100% at 100 cm' });
      wb.strip.set([tile]);
      const box = h('div');
      wb.stage.appendChild(box);
      chart = new BL.Chart(box);
      const plot = () => chart.set({ label: 'Dose rate against distance', empty: 'Press Measure to add a point.',
        x: { label: 'Distance', unit: 'cm', min: 0, max: 300 }, y: { label: 'Dose rate', unit: '%', min: 0 },
        series: [{ name: 'Measured', color: '--s1', markers: true, pts: pts.slice().sort((a, b) => a[0] - b[0]) }] });
      function measure() { const r = rate(dist.value); pts.push([dist.value, r]); tile.update({ value: r }); plot(); }
      plot();
      wb.trace({ chart: chart });
      wb.setup(arg, () => { if (pre) dist.set(pre.d, true); });
      if (arg && !pre) BL.unknownArg('invsq', arg);
    },
    leave() { if (chart) { chart.destroy(); chart = null; } },
  };
})();
```

## 5. The beam interface (`src/mods/a_beams.js`)

`BL.beams.list()` and `BL.beams.get(id)`. The generic models are `x6`, `x6fff`, `x10`, `x10fff`, `x15`, `x18`, `x7mrl`,
`co60`, `e6`, `e9`, `e12`, `e16`, `e20`; the others are matched to published data on named machines. A model gives, in
water: `pdd(d, fs, ssd)` (% of the axis maximum; fs is the side of the square field at the surface), `tpr(d, fs)`
(photons), `oar(x, d, fs, ssd)` (off-axis ratio; fs at the isocentre distance), `scp(fs)`, `sc(fs)`, `sp(fs)`,
`dmax(fs)`, and `dose(x, y, d, {fx, fy, ssd})` in cGy per MU (1 cGy per MU at `cal`). The header of the file lists the
other fields. Read values at run time; never copy the numbers.

## 6. Content schemas

**Keys.** A question's topic `t` is the id of its module, except for these modules, which use an older key: atomnuc
(atomic), photons (photon), particleint (charged), ionchambers (cavity), refdosimetry (refdos), linacprinciples (linac),
photonbeams (xbeam), electronbeams (ebeam), protonphysics (proton), mrlinac (mrl), linacshielding (shield), montecarlo
(mc). The accepted topics are `TOPICS` in `tools/check_bank.mjs`; the area keys are in `BL.AREAS`.

**Module** (a unit of the syllabus), in `src/content/<name>.js`:

```js
BL.addModule({ id: 'mymodule', area: 'planning', title: 'Dose calculation', blurb: 'A sentence.', topics: ['mymodule'],
  lo: ['5.2.1'],                                    // see the coverage tables of research_notes
  teap: 'Where this sits in the TEAP framework.', abr: 'Where it sits in the ABR and AAPM lists.',
  lesson: [['Heading', 'html']],                    // 6 to 12 sections of roughly 90 to 220 words
  facts: ['a short fact'], links: [['tps', 'Open the planning system']], scenes: [], assign: [],
  tutorials: ['tankpdd'], refs: [['khan', 'the chapters on dose calculation'], ['podgorsak', 'Chapter 11']] });
```

Lesson html may use `b, i, sub, sup, br, p, ul, ol, li, code` and `<table class="tbl">`. Define every symbol, give units
and include a worked number where the topic allows. The lesson page shows the sections with an outline, the terms the
lesson defines and links to the labs that its `links` name (a link is added to a heading only where the title fits it).
A lesson stores the place where the trainee stopped in the store key `readAt`, by module id.

**Reading references** are `[key, where]`. Registered keys are in `src/content/00_refs.js`; add another with
`BL.addRefs({key: {cite, kind, free}})` and a full citation. Give a chapter number only for the IAEA handbook
(`podgorsak`, 2005 edition); its sixteen chapters are listed in `BL.REFS.podgorsak.chapters`.

**Figure** (a lit picture in a lesson), in `src/content/f_<name>.js`:

```js
if (!BL.figure) return;                             // a page without the plug-in files has no figures
BL.figure({ lesson: 'photonbeams', section: 'Depth dose: build-up, maximum and fall-off', after: 1,
  caption: 'What is drawn and for which conditions. What to notice.', lab: 'tank-pdd6',
  draw: F => {
    const b = BL.beams.get('x6'), pts = F.curve(d => b.pdd(d, 10, 100), 0, 30, 151);
    return { chart: { x: { label: 'Depth in water', unit: 'cm' }, y: { label: 'Dose (% of maximum)', unit: '%' }, series: [{ name: '6 MV', pts }] },
      words: 'At 10 cm the dose is ' + F.n(F.at(pts, 10), 1, '%') + '.' };
  } });
```

It stands after block `after` of the section with that title (paragraphs, lists and tables count; 1 if left out).
`draw` returns one `chart` (or two side by side, each with a `label`), `pictures` (one to four) or an `svg`, and
`words`: the same in a few sentences for a reader who cannot see it, shown under "In words". The header of
`src/mods/figures.js` describes every option: `tags`, `rings`, `zones` and `levels` of a chart, `aspect`, `label`,
`labName`, and the pieces `F.seg`, `F.arrow`, `F.wave`, `F.path`, `F.poly`, `F.box`, `F.disc`, `F.text`, `F.dim`,
`F.arc` and `F.bars` for a drawing.

A figure is made by the program's own models when the lesson opens: never type its numbers, state the conditions in the
caption, and take every number of the words from the values that are drawn (`F.n`, `F.at`, `F.peak`, `F.cross`). When a
lesson is rewritten, `tools/t_v4_figures.mjs` reports each figure whose paragraph has moved; look at the page, then run
it with `--places`.

*Where else a figure is used.* `BL.figures` holds `all()`, `of(lessonId)`, `put(id, sections, o)` (the lesson page calls
it), `cover(id)`, `gallery(root)`, `tools` and `plain`.

- `BL.figures.cover(id)` returns the plate of the first figure of lesson `id`, or null. Home puts it in its lit window
  when the next step is that lesson. The plate is `{ el, title, mount(), end() }`: append `el`, call `mount()` once it is
  in the page, and call `end()` when the page is left.
- `BL.figures.gallery(root)` fills `root` with the wall of all figures, with a search and an area filter, and returns
  `stop()`. A plate is made when it comes within 500 px of the window and given back when it leaves. The Library's
  Figures tab calls it; call `stop()` when the page is left (the wall also ends with the page through `ui.onLeave`).

**Questions**, in `bank/q_<name>.json` (a JSON array); `node tools/check_bank.mjs bank/q_<name>.json` checks the file:

```json
{ "id": "pl-001", "t": "planning", "lv": 2, "q": "stem", "o": ["A", "B", "C", "D"], "a": 1, "x": "explanation" }
{ "id": "pl-w01", "t": "planning", "kind": "sa", "marks": 3, "q": "...",
  "points": ["one per mark", "...", "..."], "x": "model answer" }
{ "id": "pl-p01", "t": "planning", "kind": "wp", "marks": 8, "q": "...", "steps": ["...", "..."], "ans": "1.37 mSv/h",
  "num": [{ "label": "(a)", "of": "dose rate at 2 m", "v": "1.37", "unit": "mSv/h" }] }
```

`lv`: 1 recall, 2 understanding, 3 reasoning or calculation. Multiple choice has exactly four options, one unambiguously
best. The options have equal form: the same grammar and detail and nearly the same length, so that the right one cannot
be picked by its shape; in a numeric question it is not in the middle more often than chance. `check_bank.mjs` gates
both. Every wrong option is the result of a named mistake. The explanation names it by what it says, never by its place,
because the options are shuffled.

A written question (`sa`) has 3 to 8 marks. In a worked problem (`wp`) `v` is the number exactly as printed in `ans`,
without spaces between thousands or raised characters; the page sets them. When a problem has several typed answers,
each `num` entry carries `of`, the quantity in plain words, which the page shows beside the box; the names within one
problem differ. An optional `tol` needs a `tolWhy`; no numeric answer means `"num": []` and a `numNone` reason. Only `num`
and `numNone` may be added to an existing worked or written question; `tools/t_w2a_num.mjs` checks them. Allowed tags:
`sub, sup, i, b, br`. Check every number by running the arithmetic.

**Tutorial** (a guided practical), in `src/content/<name>.js`:

```js
BL.addTutorial({ id: 'tankpdd', title: 'Measure a depth-dose curve', area: 'beams', level: 1, minutes: 25,
  summary: 'What you will do and learn.', modules: ['photonbeams'],
  steps: [{ h: 'Set up the tank', body: 'html', go: ['tank-pdd6', 'Open the water tank'] },
    { h: 'Scan', body: 'html', ask: { q: 'What depth of maximum?', ans: 1.5, tol: 0.15, unit: 'cm', why: 'html' } },
    { h: 'Think', body: 'html', ask: { q: 'Why?', model: 'html model answer' } } ],
  wrap: 'What to take away.', refs: [['podgorsak', 'Chapter 6']] });
```

`tol` is absolute. Set `ans` from a run through the simulator's own functions, with a `tol` that covers its noise. A step
with `go` takes the question of the step into the lab, in the guide strip, so name the buttons as they stand on the
screen.

## 7. Tests

`node tools/run_tests.mjs` runs every `tools/t_*.mjs`, the question-bank check and the smoke test (every page opens,
every cross-link resolves), two at a time. A word filters by file name; `--list` only names the tests; `--no-build`
skips the build; `--loose` turns broken links into notes; `--full` adds the three physics suites `test_engine.mjs`,
`test_lab.mjs` and `test_levels.mjs` and the skin check. It shows the last three lines of each test, so run a failing
test on its own. `node tools/smoke.mjs mods/yourfile.js` opens the base program with only your plug-in.

**In Node.** `tools/dom.mjs` is a small stand-in for a browser:

```js
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/invsq.js'] });      // content: 'all' adds the lessons
app.visit('invsq-far');
app.click('#invsq-run');
await app.until(() => app.text('#invsq-rate-value') === '25', 5000);
const ok = !app.errors.length && Math.abs(app.BL.invsq.rate(200) - 25) < 1e-9;
console.log(ok ? 'ok' : 'FAILED');
process.exit(ok ? 0 : 1);
```

`app.input(selector, value)` fills a control and `app.pump(n)` runs n frames. The header of `tools/dom.mjs` lists the
options of `boot`: `storage`, `storageFails`, `workers`, `observers`. The stand-in does not parse `innerHTML`, its
canvases only count drawing calls, and its sizes are fixed. Test calculations against known answers: analytic limits,
conservation, symmetry, the Monte Carlo engine.

**Browser jobs.** Run `node tools/browser_tests.mjs --list` to see the groups, then, after a build, run
`node tools/browser_tests.mjs reading` or another group. Pushing a `test/` branch runs the groups on Windows.
Each job requires a browser and the built page. Logs go to `browser-logs/`. One retry is allowed and reported.
The four page groups split the full route list between them. The twelve first-view groups distribute
the visible setup routes by index and check each route at both sizes. Add new browser suites to the runner and add
any new group to the workflow matrix.

**In a real browser.** `tools/browser.mjs` drives an installed Chromium-based browser on the built page: `launch`, then
`open(file, route)`, `eval`, `waitFor`, `errors`, `screenshot`, `close`. It looks only in the usual install folders of Windows; on
any other system set `BL_BROWSER` to the browser file. Without a browser these tests print a note and pass, as in the automatic
checks: a pass in a place with no browser says nothing about the browser parts. In a test that uses both, run the
browser part before `boot`. Build first: these tests read `beamline-lab.html`, or the file or address given with
`--page`.

| Test and run line | What it holds |
|---|---|
| `node tools/t_v4_pages.mjs [--all] [--only <route or regex>] [--list] [--against <file>] [--baseline <file>] [--spacing wcag] [--page <file or URL>]` | console errors, pages wider than the window, cut or overlapping text, targets under 24 x 24 px, text under 12 px, units in capitals, focus hidden behind bars. The quick set of 12 routes takes about a minute. `--all` runs every route (`--all --list` prints them; 89 in this build) at five sizes in dark and two in light. Only faults missing from the baseline fail: `--against <file>` names another baseline, and by default the quick and the full run use `tools/v4_pages_baseline.json`. The file covers all 89 routes and holds nine known entries, each of them a page of text whose first picture or control starts below the first view. After a deliberate change write a new baseline with `node tools/t_v4_pages.mjs --all --baseline tools/v4_pages_baseline.json` |
| `node tools/t_v4_fold.mjs [--only <regex of sections>] [--setups]` | toolbar, picture and first read-outs show together at 1440 x 900 and 375 x 812. Known failures stand in `tools/v4_fold_known/<section>.json`; one that now passes must be removed. `--setups` tries every set-up of each lab. About 7 minutes for all labs |
| `node tools/t_v4_memory.mjs [--routes a,b,c \| --all] [--visits 4] [--page <file or URL>]` | visits each of 13 pages several times (`--all` takes every view that has set-ups) and fails when more than 60 elements or 10 listeners stay behind a visit. About 2 minutes. Run it after a change to a page's `enter` or `leave` |
| `node tools/t_v4_figures.mjs [--data] [--only <regex on the lesson id>] [--places] [--shots <folder>] [--with <file>] [--page <file or URL>]` | every figure of the lessons: values finite, points on their curves, captions of one to three sentences, words with numbers, a way into a lab that exists, a place after the paragraph named in `tools/v4_figure_places.json`. `--data` runs only the part that needs no browser (a few seconds). `--places` writes the places file anew after you have looked at the pages. `--with <file>` tests the figures of a file that is not in `src/content` yet. Without `--data` it also opens each lesson and the wall in a browser |
| `node tools/t_v4_access.mjs [--page <file or URL>] [--only <regex>] [--sizes <WxH,WxH>] [--part rules\|layers\|walks\|forced\|text] [--json <file>] [--strict]` | the frame in a real browser: no control without a name, no field without a label, no repeated id, no skipped heading level, no control under 24 x 24 px, no text under 4.5 to 1 contrast, on every page of the frame, dark and light; the same zeros in what opens over a page (the drawer, the pathway menu, search, Display and access, the list of keys, the import window); no live region in the frame but `#announcer` and the search's own; and three walks by real keys from Home to a lab, where the focus is on a visible element at every step. Faults inside a section's own page are listed and fail only with `--strict` |
| `node tools/t_v4_type.mjs`, `node tools/t_v4_cascade.mjs` | the type scale and the cascade rules of section 2 (they read files only) |
| `node tools/t_v4_kit.mjs`, `t_v4_kit2.mjs`, `t_v4_kit3.mjs`, `t_v4_workbench.mjs [--no-browser]` | the contracts of section 4 |
| `node tools/t_v4_state.mjs` | parts whose state changes: a drawing changed while it was hidden, panes, images, tools that fold, messages and the change of page |
| `node tools/t_v4_settle.mjs`, `t_v4_settle_shell.mjs`, `t_v4_settle_search.mjs` | "Reset set-up" and the changed mark, the place kept when a page builds itself again, missions in reach, the display sheet on a phone, every question the search lists |
| `node tools/t_v4_stage.mjs`, `t_v4_chart.mjs`, `t_v4_motion.mjs`, `t_v4_first.mjs` | the full window and the trace, the chart, the motion rules and messages, and the first run |
| `node tools/t_v4_nav.mjs`, `t_v4_labs.mjs`, `t_v4_home.mjs`, `t_v4_palette.mjs`, `t_v4_display.mjs`, `t_v4_phone.mjs` | navigation, All labs, Home, search, Display and access, the bottom bar |
| `node tools/t_v4_reading.mjs`, `t_v4_learn.mjs [--counts]`, `t_v4_quiz.mjs`, `t_v4_tank.mjs` | the lesson page, the Learn menus, the question runner by keyboard, the water tank |
| `node tools/t_w2a_start.mjs --only <section or mission id>` | a mission starts from the set-up it names |

These tests cover parts of accessibility only. Screen-reader speech has not been tested, and no conformance with a
standard is claimed.

## 8. Handing over a change

Before you hand over a change:

- `node tools/run_tests.mjs` passes and its browser tests were not skipped; add `--full` after a change to the engine or
  the bench.
- `node tools/t_v4_pages.mjs --all` shows no new fault after a change to the kit, the shell or the styles.
- `node tools/t_v4_memory.mjs --routes <your route>` shows nothing left behind after a change to a page's `enter` or
  `leave`; `node tools/t_v4_figures.mjs` after a change to a lesson or a figure.
- You have used the changed page by keyboard, at 375 px wide, in both themes and at 150% text.
- `CHANGELOG.md` and the documents name what a user will notice.

Describe the change in a few lines: what it does, the checks you ran and their results, what failed, and what you did
not test or could not verify.
