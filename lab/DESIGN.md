# Beamline Lab design system

Every section is built from the same tokens (in `src/page.html`), the same components (`BL.ui`, in `src/ui.js`) and
the same three layouts. The two reference sections are the **Water tank** (`src/mods/tank.js`) and **Beam models**
(`src/mods/beamview.js`): copy their structure. DEV.md section 1 still applies in full.

## 1. Identity

A calm, precise scientific instrument. Think of good laboratory software: quiet casework, one dark screen where the
physics happens, numbers set in tabular mono digits, and nothing that moves unless the physics moves.

- **Casework** (page, cards, rail) is light or dark with the theme. **The stage** (simulation pictures, beam's-eye
  views, dose maps) is always dark, in both themes, so colour maps and beam light read the same everywhere.
- One accent colour (mineral green) for the current choice, primary actions and focus. Colour otherwise carries data only.
- Sentence case everywhere. Labels say what a thing is and its unit: "Field size, X (cm)".
- Numbers: mono, tabular, right-aligned in tables, units always shown, uncertainty shown when it exists.
- No decoration that carries no information: no gradients on casework, no shadows inside the stage, no emoji.

## 2. Tokens

Use tokens, never raw colours, for anything outside a canvas. On a canvas read them with `BL.css('--token')` and redraw
on `BL.onTheme` (the stage kit and BL.Chart do this for you).

### Colour roles (casework)

The values are the ones the page ships (the token blocks at the top of `src/page.html` and the instrument-shell lines
near the end of its stylesheet, which set the background, surfaces and accent); `tools/t_w1_platform.mjs` checks that this
table and the page agree.

| Token | Role | Light | Dark |
|---|---|---|---|
| `--bg` | page background | `#f3f6f4` | `#0e161a` |
| `--surface` | cards, panels, inputs | `#fbfcfb` | `#162025` |
| `--surface-2` | rail, table heads, hover | `#edf2f0` | `#19262b` |
| `--well` | wells, tracks, quiet fills | `#e9edeb` | `#101b20` |
| `--ink`, `--ink-2`, `--ink-3` | text: primary, secondary, muted (all at least 4.5:1 on `--surface`) | `#101817` `#44504e` `#5f6b69` | `#e9f0ef` `#b4c1bf` `#8d9b99` |
| `--line`, `--line-2` | hairlines; quiet edges (cards, menus, table heads) | `#dde3e1` `#c3ccc9` | `#2b393d` `#364446` |
| `--line-ctl` | the edge of a form control: inputs, selects, number boxes, segmented controls, the switch and slider tracks (at least 3:1 on `--bg`, `--surface`, `--surface-2` and `--well`) | `#768481` | `#677a7f` |
| `--accent`, `--accent-2`, `--on-accent`, `--tint` | current choice, primary action, its hover, text on it, its soft fill | `#086756` `#05503f` `#ffffff` `#dceee7` | `#83d6ba` `#a6e6cf` `#042022` `#203e37` |
| `--focus` | focus ring, in the accent's hue (at least 3:1 on every casework background) | `#097a65` | `#9be3c9` |
| `--good`/`--good-bg`, `--warn`/`--warn-bg`, `--bad`/`--bad-bg` | status only (pass, check, fail): always with an icon and a word | | |
| `--star` | earned stars and the "complete" edge of a mission (at least 3:1 on `--surface` in both themes) | `#a87200` | `#f2bd4b` |
| `--overlay` | behind dialogs, sheets and the tour | | |

### The stage (dark in both themes)

`--screen` (background), `--screen-2` (bars), `--screen-3` (raised: toolbar buttons), `--screen-ink`, `--screen-dim`,
`--screen-line`, `--screen-grid`; beam light `--lamp` (amber) and `--lamp-off`; `--laser` (red laser lines),
`--lightfield` (the light field), `--water` (water in a tank). Series on the stage: `--ss1` … `--ss4`.

### Series (categorical) colours

`--s1` blue, `--s2` orange, `--s3` aqua, `--s4` magenta, in that order, never cycled, **at most four on one chart**.
Validated (OKLab ΔE, colour-vision deficiency simulation) for all pairs in both themes against `--surface`: worst
CVD ΔE 8.8, worst normal-vision ΔE 18 or more. (`--s4` was violet; it failed against blue for protan and deutan
viewers, so it is now magenta.) `--s3` is below 3:1 on the light surface: a chart that uses it keeps its legend, its
tooltip and its table or CSV export (BL.Chart always has all three). When a model and a measurement share a chart, the
model is solid and the measurement dashed or with markers, so the two differ by more than colour; a reference curve
that is not a series of its own (the true dose under a simulated scan) is drawn in the ink colour, dashed.

### Typography

Display `--font-d` (Barlow Semi Condensed: headings, buttons, labels), body `--font-b` (IBM Plex Sans), numbers
`--font-m` (IBM Plex Mono, tabular). Line height 1.5 for body text, 1.15 to 1.25 for headings and numbers. Measure: 68
characters for prose, about 84 for a page's purpose line.

| Token | px | Used for |
|---|---|---|
| `--t-xs` | 12 | **the minimum for any text**: units, hints, eyebrows and group titles (uppercase, tracked), table heads, slider scales, tile sub-lines, the version line. Subscripts and superscripts never go below it (`max(12px, .75em)`) |
| `--t-s` | 13 | secondary text: list sub-lines, help popovers, the breadcrumb's area, tile labels (13, display face) |
| `--t-m` | 14 | the default: body text, controls, menus, the sidebar (13.5) |
| `--t-l` | 16 | reading text in lessons; panel titles; list headings (area rows, module titles) |
| `--t-xl` | 19 | dashboard section headings, dialog titles |
| `--t-2xl` | 24 | titles of a block inside a page (the "continue" card); page titles on a phone |
| `--t-3xl` | 30 | page titles (the workbench title is 28, the home page's h1 34) |

Numbers in tiles: 22 px, one step smaller (18) for a value of 11 to 13 characters and two steps (15) beyond that, then
they wrap: a value is never cut. In the rail and in `tiles({ dense: true })`: 19, 16, 14. 11 px is allowed only for
dense tick labels on charts and stage axes (canvas text), never for HTML text.

### Space, radius, elevation, motion

- Spacing scale: `--sp-1` 4, `--sp-2` 8, `--sp-3` 12, `--sp-4` 16, `--sp-5` 24, `--sp-6` 32, `--sp-7` 48 px.
  4 between an icon and its text; 8 between related controls and chips; 12 between fields in a group; 16 between
  cards and panels (and the page gutter `--gutter` on phones); 24 between page regions (and the gutter from 1024 px);
  32 and 48 only for large breaks.
- Radius: `--r-xs` 3 (chips inside controls), `--r-s` 6 (controls), `--r` 10 (cards, stage), `--r-l` 14 (dialogs, sheets).
- Elevation: `--e1` cards (in effect a hairline: surfaces are separated by their border, not by shadow), `--e2` popovers
  and menus, `--e3` dialogs, sheets and the navigation drawer. Nothing inside the stage casts a shadow. `--shadow` is
  kept and equals `--e1`.
- Flat nesting: a card or panel inside another card, panel, the rail or a disclosure loses its box (border, shadow,
  background); its heading and the spacing carry the grouping. Tiles inside a box sit on `--surface-2` without a
  border. Never draw a box in a box in a box.
- Motion: `--t-fast` 120 ms (hover, press), `--t-mid` 180 ms (open, close), `--ease`. Only state changes animate; the
  stage animates only what the physics does (a scan moving, particles). With `prefers-reduced-motion` every transition
  and animation is off (global rule) and simulations jump to their result (`BL.ui.reduced()`).

## 3. Layouts

### The shell (every page)

```
+-------------------+---------------------------------------------------------------+
| BEAMLINE LAB      | Beam lab > Water tank          [Search  Ctrl K] (o) [ROMP v] 4%|  top bar, sticky, 53 px
+-------------------+---------------------------------------------------------------+
| [] Learn        > |                                                               |
| () Physics lab  > |   the page (.wrap: max 1560 px, gutter 16 px, 24 px from 1024)|
| |  Beam lab     v |                                                               |
|      Beam models  |                                                               |
|    | Water tank   |                                                               |
|      ...          |                                                               |
| (o) Planning    > |                                                               |
| ...               |                                                               |
+-------------------+                                                               |
| Sections for ROMP |                                                               |
| [o] Show all      |                                                               |
+-------------------+---------------------------------------------------------------+
```

- **Sidebar** (`#side`, 252 px, from 1024 px): the brand, then `#nav`: one group per area (`BL.GROUPS`, icon from
  `BL.ui.GROUP_ICON`) that has sections for the chosen pathway (`BL.sections(group)`), each a button (`#nav-g-<group>`,
  `data-g`) opening its list (`#nav-list-<group>`) of section links (`data-s`, `aria-current="page"` on the current
  one). The current group opens; a group the trainee opens or closes stays so (`BL.store` key `navOpen`). The footer
  (`#side-foot`) says which pathway the sections follow and holds "Show all sections" (`#side-showall`). It scrolls on
  its own. Drawn by `drawNav` in core.js; wired by `BL.ui.install`.
- **Drawer** (below 1024 px): the same sidebar slides in over the page from the menu button (`#top-menu`). Escape, the
  close button, the backdrop or following a link closes it; while it is open focus stays inside it (Tab goes round),
  the page behind (`#shell`) is inert, and the focus returns to the menu button. `BL.ui.drawer.open()`, `.close()`.
- **Top bar** (`.top`, sticky): menu button (narrow screens), the breadcrumb `#crumbs` ("Area > Section"; on a set-up or
  a sub-page the section is a link back), search (`#top-search`, opens the Ctrl+K palette, which also offers the full
  text search; hidden on the home page, which has its own search box), theme (`#top-theme`), pathway (`#role-chip` and
  its menu), the due count (`#top-due`) and progress (`#top-progress`, hidden below 640 px). Nothing in it is ever
  clipped: from 360 to 1920 px it drops words, never controls. `--top-h` holds its height for sticky offsets.
- `<html data-route="…">` names the open view, for the few shell rules that depend on it.

### (a) Workbench: every simulator

```
+-----------------------------------------------------------------------------------+
| EYEBROW                                                                           |
| Title                                                                  [actions]  |
| One or two lines of purpose, clamped to two lines … Show more                     |
| SET-UPS  (chip) (chip) (chip) (chip)  (More set-ups (5) v)        one line, always |
+--------------+--------------------------------------------------------------------+
| Controls     |  STAGE (dark)  [toolbar: run, stop | zoom, fit | export]            |
| [group]      |  canvas or SVG, plus a live chart beside it if the page needs one  |
|  slider      +--------------------------------------------------------------------+
|  seg         |  tile  tile  tile  tile   (results strip: the numbers that matter) |
| [group]      +--------------------------------------------------------------------+
|  select      |  panel (chart)      panel (table)                                  |
|  toggle      |  panel (log, span-all)                                             |
+--------------+--------------------------------------------------------------------+
| About this model and its limits: one visible paragraph + a disclosure             |
+-----------------------------------------------------------------------------------+
```

The page head is short: at most about 220 px at 1280 px wide and 260 px on a phone. The purpose is clamped to two lines
with a "Show more" button when it is longer. The set-ups are one control: on one line, as many chips as fit (the current
one always stays in sight) plus "More set-ups (n)", a menu of the rest; below 768 px a single "Set-ups (n)" button opens
the whole list as a sheet. Chips are links (`href="#view-id"`, id `view-preset-id`, `data-preset`), so tutorials, tests
and a new tab all reach them. Never more than two rows of navigation inside a page: page tabs (underline) and, if a page
needs them, sub-tabs (`BL.ui.tabs({ sub: true })`, a small segmented control).

The rail is 280 px (300 from 1440 px) beside the stage when the content column is wide enough: from 1180 px with the
sidebar, and from 1000 to 1023 px without it (sticky under the top bar, scrolling on its own). Otherwise it sits on top
behind a "Controls" bar, collapsed at first. Code:

```js
const wb = BL.ui.workbench({ id: 'tank', eyebrow: 'Beam lab', title: 'Water tank',
  purpose: 'A scanning water phantom: …', presets: { view: 'tank', current: arg },
  limits: 'The true dose is this program’s beam model; …', about: [h('p', …)] });
root.appendChild(wb.root);
wb.rail.appendChild(BL.ui.group('Beam and field', [ BL.ui.select({ id: 'tank-beam', label: 'Beam', items, value, onChange }), … ]));
wb.toolbar.appendChild(BL.ui.button({ id: 'tank-run', label: 'Run scan', icon: 'play', kind: 'primary', onClick }));
wb.stage.appendChild(canvas);           const st = BL.ui.stage(canvas, { world, draw });
wb.tiles.appendChild(BL.ui.tile({ id: 'tank-tile-dmax', label: 'Depth of maximum', unit: 'cm' }));
wb.panels.appendChild(BL.ui.panel('Analysis', table, { id: 'tank-analysis', span: 'all' }));
```

Markup produced (for reference and CSS only; always build it with `BL.ui.workbench`):

```html
<div class="wrap wb" id="tank">
  <header class="wb-head"><div class="wb-head-main"><div class="wb-eyebrow">Beam lab</div>
    <div class="wb-title-row"><h1 class="wb-title" id="tank-title">Water tank</h1>(<div class="wb-head-actions">…</div>)</div>
    <p class="wb-purpose is-clamped" id="tank-purpose">…</p><button class="wb-more" id="tank-purpose-more">Show more</button></div>
    <nav class="ui-chips" id="tank-presets"><span class="ui-chips-title">Set-ups</span><div class="ui-chips-row"><a class="ui-chip"
      id="tank-preset-pdd6" href="#tank-pdd6" data-preset="pdd6">…</a>…</div><button class="ui-chips-more">More set-ups (3)</button>
      <button class="ui-chips-open">Set-ups (7)</button></nav></header>
  <div class="wb-body">
    <aside class="wb-rail"><button class="wb-rail-toggle">Controls</button><div class="wb-rail-body">groups…</div></aside>
    <div class="wb-main">
      <section class="wb-stage screen"><div class="wb-toolbar" role="toolbar">…</div><div class="wb-stage-body">…</div></section>
      <div class="ui-tiles wb-tiles">…</div>
      <div class="wb-panels">…</div></div></div>
  <section class="wb-about"><h3>About this model and its limits</h3><p class="wb-limits">…</p><details class="ui-disc">…</details></section>
</div>
```

Rules: one primary button (Run) in the toolbar; Stop and Clear next to it; zoom, fit and export at the right end of the
toolbar. Toolbar helpers: `h('span', { class: 'sep' })` pushes what follows to the right, `h('span', { class: 'vr' })`
is a divider, `h('span', { class: 'wb-status' }, h('span', { class: 'lamp' }, h('i'), 'Ready'))` is the run lamp
(add class `on` while running). A line of status text under the picture goes in `h('div', { class: 'wb-stage-foot' })`
appended to `wb.stageEl`. Panels that come and go (a fault finder, a log) sit in `h('div', { class: 'wb-slot' })`
wrappers: a slot is `display: contents`, so its panel is still a grid item (and `span: 'all'` works), and an empty
slot takes no room. Results that change with every run go in tiles; anything with more than six numbers goes in a table panel.
`stage: 'surface'` gives a light stage for pages whose main object is a chart rather than a picture (Beam models).

### (b) Reading: lessons and tutorials

`BL.ui.reading({ eyebrow, title, lead })` returns `{ root, body, side, buildContents }`. Body text at 68 characters,
16 px; h3 headings feed the contents list on the right (hidden below 1100 px). Callouts (`BL.ui.callout`) for
"Key point" (note), "Common mistake" (warn) and "Try it" (tip, with a link to a preset). Figures with
`BL.ui.figure(content, caption, { n })`: caption under the figure, starting "Figure n." and saying what to look at.
Equations with `BL.ui.equation(html, { n })`: centred, numbered on the right, every symbol defined in the next sentence.

### (c) Dashboard: progress and overviews

A page title row, then a row of tiles (`BL.ui.tiles`), then a grid of panels (`<div class="ui-dash">`, two to three
columns of `BL.ui.panel`). Tables are sortable (`BL.ui.table({ sortable: true })`). One idea per panel, the most
important at the top left. Progress is a bar (`.bar > i`) plus the number, never a bar alone.

The home page follows this and stays short: the title with the one search box; **Today** (`#home-today`: about fifteen
minutes built from the reviews due, the study plan or the module under way, and one mission, with one Start button)
beside **Continue where you left off** (the module, then "Recently": the last simulators and tutorials, from
`BL.places()`), "Due soon" and, for a trainee who has not begun, "Start here"; **Your progress** (`#home-progress`: the
streak with the last fourteen days, four numbers, milestones with the next one and how far there is to go, and a ring
per area of the syllabus that opens the area below); a row of the pathway's simulators; the syllabus as one list of
areas, collapsed (each opens onto its modules, and the choice is kept); a quiet "What this is and is not" at the end.
Long lists elsewhere follow the same pattern: grouped, collapsed, with a count on each group (the missions page does it
too).

## 4. Components (BL.ui)

Every component returns an element. If it holds a value: `el.value` (get, set without firing), `el.set(v, true)`
(set and fire), `el.onChange(fn)`. Ids: the control you type into or click has `opts.id`; its labelled wrapper is
`id-field`, parts are `id-part`. Give every control an id (tests use them).

| Component | Use it for | Notes |
|---|---|---|
| `slider({ id, label, min, max, step, value, unit, format, log, live, help, hint, onChange })` | a continuous physical quantity with a sensible range | number box carries the id and takes typed values (decimal comma accepted); range is `id-range`; arrows step, Shift or PageUp/PageDown 10 steps, Home/End; `log: true` for spans over a decade; `live: false` fires only on release |
| `number({ id, label, value, min, max, step, unit, decimals, empty })` | a precise value, or one without a natural range | clamps on commit, arrows step, Escape reverts |
| `stepper({ … })` | small integers (fraction count, number of beams) | `id-dec`, `id-inc` |
| `select({ id, label, items, value, numeric })` | five or more choices, or long names | items `[[v, label]]`, `{ value, label, disabled }`, `{ group, items }` |
| `seg({ id, label, items, value, multi, min })` | two to five short choices seen at once | a radio group (arrow keys); `multi` for toggles (value is an array); buttons `id-value` |
| `toggle({ id, label, value, check })` | on or off | a switch; `check: true` for a tick box in a list |
| `chips({ view, current, items, wrap })` | the preset set-ups of a section (the workbench makes them) | links to `#view-id`, ids `view-preset-id`, `data-preset`; one line plus "More set-ups (n)"; "Set-ups (n)" below 768 px; `wrap: true` shows every chip; `nav.setCurrent(id)` |
| `menu(button, { items, title, label })` | a short list of choices or links behind a button | items `{ label, sub, href, current, onSelect }`; a popover, a sheet on a phone; arrow keys, Escape; returns `{ open, close, isOpen }` |
| `notice({ id, textId, text, summary, open })` | the statement about named machines, wherever a named machine is offered | one quiet line, "Named machines are teaching models matched to published data. About these data", that opens `BL.machines.notice`; the full text keeps its id (`textId`, default `id-text`) |
| `button({ id, label, icon, kind, size })` | actions | kinds `primary` (one per region), `quiet`, `danger`; icon-only needs `ariaLabel` |
| `tile({ id, label, value, unit, sub, state })`, `tiles(list, { dense })` | the headline numbers of a run | `el.update({ value, sub, state })`; state `good`, `warn`, `bad` shows an icon and a word; the label wraps (two lines are normal) and a long value is set smaller, then wraps: nothing is ever cut |
| `table({ id, columns, rows, sortable, empty })` | more than six numbers, comparisons | columns `{ key, label, labelHtml, num, format, cellId }`; returns the scrolling wrapper, `.setRows(rows)` |
| `panel(title, body, { id, actions, help, span })` | a titled analysis block | `span: 'all'` for full width |
| `group(title, kids, { collapsible, open })` | a block of controls in the rail | at most about six controls per group |
| `help(text, { label })` | the definition of a quantity, a convention | an "i" button with a popover; never hide something a trainee must read |
| `callout(kind, body, { title })` | note, tip, good, warn, bad | warn for "the number you see is not dose" kinds of message |
| `disclosure(summary, body, { open })` | long explanations, method details | |
| `tabs({ id, items, value, sub, onChange })` | two to eight views of one object | tabs `id-value`, arrow keys move, `el.panel` is the tab panel; page tabs are underline tabs (they wrap on a wide screen and scroll with faded edges on a phone); `sub: true` for the second level, a small segmented control |
| `modal({ title, body, actions, wide, sheet })` | a short task that must finish before going on | native dialog; Escape closes; focus returns; `sheet: true` makes it a sheet along the bottom of a phone screen |
| `icon(name, { size, label })` | inside buttons and labels | names in `BL.ui.ICONS` (play, pause, stop, step, reset, settings, info, warning, check, close, plus, minus, download, copy, zoom-in, zoom-out, search, fit, layers, eye, ruler, crosshair, beam, chamber, chart, table, book, flask, target, shield, atom, scan, grid, lock, unlock, chevron-*, chevrons-*, more, menu, arrow-right, image, drop, sun, moon, contrast, seed, clipboard, library, home, star, star-fill, bolt, calendar, flag, clock, help, keyboard, compass, repeat) |
| `predict({ id, prompt, unit, tolerance, relative, format, label, onReveal })` | a prediction before a run (section 9) | returns `{ el, reveal(actual), reset(), value(), lock(v) }`; ids `id-input`, `id-lock`, `id-result`, `id-again` |
| `celebrate(el, 'small' \| 'big', { origin })` | the moment a goal is met (section 9) | a ring (small); ring, lift and sparks (big); a still outline with reduced motion |
| `stars(n, { max, size })`, `ring(f, { size, text, label })` | stars won; a share as a ring | both are one image with a name for screen readers |
| `missionDock(section)`, `missionCard(m)`, `missionStrip(section)` | missions (section 9) | the workbench adds the dock by itself |
| `badge(text, state)` | a status word in a table or a heading | |
| `reading`, `figure`, `equation` | lessons | see 3(b) |
| `BL.toast(text)` | confirmation of an action that changed nothing on screen ("Copied") | |

The older helpers keep working (`BL.card`, `BL.readout`, `BL.seg`, `BL.field`, the CSS classes), and now look like the
new ones, but new code uses `BL.ui`.

## 5. The stage kit and charts

`const st = BL.ui.stage(canvas, opts)` sizes the canvas to its container (height from `aspect`, `height`, `minH`,
`maxH`), sets the backing store to width × devicePixelRatio, redraws on resize and theme change, and gives a world
transform: `opts.world = { x0, x1, y0, y1 }` in cm (or any unit), `yUp` for physics axes, `pad`. Call `st.redraw()`
after a change (it draws once on the next frame) and `st.destroy()` in `leave`. Your `draw(ctx, st)` works in CSS
pixels; convert with `st.toScreen(x, y)`, `st.toWorld(px, py)`, `st.len(d)`.

- Zoom: Ctrl or Cmd with the wheel and a two-finger pinch zoom about the pointer; a plain wheel scrolls the page; `+`,
  `-`, `0` on the focused canvas; `st.tools(prefix)` gives zoom-in, zoom-out and fit buttons for the toolbar. Drag pans
  when `pan: true`. Tools that drag things on the picture use `onPointer(kind, [wx, wy], ev)` and return true.
- Helpers: `st.text(s, x, y, { size, color, align, halo })` (a halo of the stage colour keeps text legible over data;
  never below 11 px), `st.arrow`, `st.dim(x1, y1, x2, y2, label)` (dimension line), `st.scaleBar()`, `st.axis({ edge,
  from, to, at, label, unit })`, `st.grid({ step })`, `st.colorBar(map, { x, y, min, max, label, unit })`,
  `st.image(grid, map, { min, max, alpha })` (a dose wash), `st.isolines(grid, levels)`.
- `BL.ui.contour(grid, level)` is marching squares on `{ nx, ny, x0, y0, dx, dy, v }`.

BL.Chart (same spec as before, see DEV.md section 3) now also takes, per series, `band: [[x, lo, hi], …]` (shaded
uncertainty), `bandStyle: 'bars'` (error bars instead), `markers: true | 'circle' | 'square' | 'triangle' | 'diamond'`;
per chart, `diff: { label, unit, series, min, max }` (a second panel for differences, sharing x), `file` (the name of a
saved PNG), `keepZoom: false` (forget the zoom on the next `set`), and `screen: true` in the options for a chart drawn
on the stage (it uses the stage tokens and `--ss1` to `--ss4`). `BL.chartTicks` exposes the tick and number formats. Every chart has a legend whose items hide and show
series, a crosshair whose tooltip lists every series at that x (arrow keys move it when the chart has focus), drag
across the plot to zoom in x (double-click or "Reset zoom" to undo), and a menu to copy the data as CSV or download a PNG.

## 6. Data visualisation

- **Form first.** One number: a tile. A curve against depth or position: a line chart. A distribution in a plane: a
  stage image with isolines and a colour bar. Never a pie. Never two y axes: use the `diff` panel or two charts.
- **Axis labels** in sentence case with the unit in brackets: "Depth (cm)", "Dose (% of maximum)". Give `unit` in
  the spec and the chart adds it. Ticks are 1, 2, 2.5 or 5 times a power of ten; a log axis labels decades.
- **Categorical** colours `--s1` to `--s4` in order (`--ss1` to `--ss4` on the stage), at most four series; more becomes
  small multiples or a table. The colour follows the thing (a detector keeps its colour when others are hidden).
- **Sequential** maps (`BL.ui.colormap`): `dose` (deep indigo through magenta and coral to pale yellow; OKLab lightness
  rising evenly from 0.30 to 0.97, so it reads on the dark stage in both themes and in greyscale), `seq` (one blue hue,
  for light surfaces), `gray` (images), `hot`. **Diverging**: `diff` for the stage (dark neutral centre, blue for
  negative, orange-red for positive), `diff-light` for light surfaces (light neutral centre). Always centre a
  diverging map on zero and show its colour bar with the unit.
- **Dose wash**: `st.image(grid, BL.ui.colormap('dose'), { min: 0, max: 110, alpha: t => Math.min(0.85, t * 1.6) })`
  so low dose fades into the anatomy, then isolines on top.
- **Isodose lines**: `BL.ui.isoColor(level)` (the dose map lifted so every line is light enough on the stage; above 100%
  a hot-spot red). Label each line with its level ("50%") at the axis or the line end, 11 px with a halo. Lines 1.5 px;
  the prescription line 2 px.
- **Materials** on the stage: `BL.ui.mat(key)` (the bench's own table, so geometry and bench agree): water, air, lung,
  bone, pmma, plastic, graphite, concrete, aluminium, iron or steel, copper, lead, tungsten, detector, tissue.
- **Uncertainty**: a Monte Carlo or measured result carries its uncertainty: a band (`band`) for curves, error bars
  for a few points, "± 0.4% (k = 1)" in tiles and tables. Say how many histories or readings.
- **Annotation**: marks (`marks: [{ x, label }]`) for dmax, R50, field edges; short labels in `--ink-2`; never a number
  on every point. Text is never in the series colour.
- **Model and measurement**: the model solid, the measurement dashed (or with markers), the difference in a `diff` panel.

## 7. Accessibility

- Contrast: text 4.5:1, large text and graphical objects 3:1, in both themes. `--ink-3` is the lightest text allowed. The
  edge of a form control uses `--line-ctl` (3:1), never `--line` or `--line-2`.
- Focus: every interactive element shows a 2 px `--focus` ring with a 2 px offset (`:focus-visible`); never remove it. A
  slider shows the same ring round its thumb (a 2 px gap in `--surface`, then 2 px of `--focus`). The focus ring and the
  hover of a primary action (`--accent-2`) are in the accent's hue.
- Keyboard: everything works without a mouse. Radio groups and tabs use arrow keys with roving focus; sliders take
  arrows, PageUp/PageDown, Home/End; dialogs trap focus, close with Escape, and return focus; Ctrl+K opens the
  palette. Canvases that can be zoomed are focusable.
- Names: every control has a visible label (`label`) or, if icon-only, `ariaLabel`. Canvases carry `role="img"` and an
  `aria-label` that says what the picture shows now; give the same numbers in tiles or a table.
- Text: 12 px minimum for every piece of HTML text, subscripts included (11 px only for dense tick labels drawn on a
  canvas). Never cut a label or a number with an ellipsis: wrap it, or set it one step smaller. Targets: 36 px minimum
  height for controls (`.btn.small` and chips are 30 px but sit in rows with room around them; below 768 px and on touch
  screens they grow to 36, icon buttons to 36 × 36, a tick box to 24 px inside a 36 px label row, and "Show more" and
  the set-up jump buttons get a 36 px hit area without moving the layout).
- Landmarks: the sidebar navigation, the breadcrumb ("You are here"), `main`. The drawer is a modal dialog while open.
  The first thing the keyboard reaches is "Skip to main content" (`#skip-link`), which moves the focus to `#view`.
- Headings and names: the page title is the page's one `h1` (the workbench and reading titles are `h1`, set at their
  page size by their class); the window title follows the route ("Water tank, 6 MV depth dose | Beamline Lab"); the
  page language is `en-AU`.
- Check the layout in a real browser with `tools/ui_audit.js` (how to run it is at the top of that file): no horizontal
  overflow, nothing truncated, nothing under 12 px, page heads within their height, at 1280, 1024, 768 and 390 px,
  light and dark. The Node stand-in (`tools/dom.mjs`) cannot measure layout.
- Colour is never the only carrier: status has an icon and a word; series have a legend, and dash or markers when
  two could be confused.
- Motion: respect `prefers-reduced-motion` (global CSS rule plus `BL.ui.reduced()` for canvas animation).
- Width: everything works at 375 px: columns stack, the rail collapses, wide tables scroll in their own box.

## 8. Migration: what to replace with what

| Old | New |
|---|---|
| hand-made header (`legend` + `h2` + `p.muted`) and preset links or buttons | `BL.ui.workbench({ eyebrow, title, purpose, presets: { view, current } })` |
| `.tank-grid`-style two-column grids, `split` around a canvas | the workbench regions: `rail`, `stage`, `tiles`, `panels`, `about` |
| `BL.card(title, body)` for controls | `BL.ui.group(title, kids)` in `wb.rail` |
| `BL.card` for results | `BL.ui.panel(title, body, { id })` in `wb.panels` |
| `BL.field(label, input)` with `input.num` and `input-unit` | `BL.ui.number({ id, label, unit, … })` or `BL.ui.slider` |
| `BL.seg(id, items, value, fn)` | `BL.ui.seg({ id, items, value, onChange })` (same button ids) |
| a checkbox in `label.check` | `BL.ui.toggle({ id, label, value })` (same id on the input) |
| `BL.readout` rows above or below a chart | `BL.ui.tile` in `wb.tiles` |
| `table.tbl` built by hand | `BL.ui.table({ columns, rows })` (keep cell ids with `cellId`) |
| `.screen` + `.screen-bar` + `canvas` + `.screen-foot` | `wb.stage` (already a screen) + `wb.toolbar` + `BL.ui.stage(canvas)` |
| manual devicePixelRatio, ResizeObserver, onTheme code | `BL.ui.stage(canvas, { draw })` |
| local colour ramps for dose | `BL.ui.colormap('dose')`, `st.image`, `st.isolines`, `st.colorBar` |
| local marching squares | `BL.ui.contour` |
| `callout` with ad hoc text | `BL.ui.callout(kind, body, { title })` |
| "how it works" card at the end | `limits` (one visible paragraph) and `about` (the disclosure) of the workbench |
| a file input and paste box for own data | `BL.importer.open({ accept, columns, sample, onData })` (DEV.md 4b), with `BL.importer.privacyNote()` and a "Clear my data" button |

Keep every id that a test or a tutorial uses. Keep `leave()` complete: destroy stages and charts, cancel frames.

## 9. Engagement: missions, predictions, celebrations, progress

The fun comes from mastery and good feedback, not decoration: short goals with stars, a prediction before each reveal,
progress that is visible, and a small, quick mark when something is achieved. No sound, no mascots, no confetti; every
animation is off with `prefers-reduced-motion` (a still highlight takes its place). Text and colour follow sections 2
and 7: stars are `--star`, always with a count in words for screen readers.

### Missions (core.js registry and API; ui.js dock)

```js
BL.addMission({ id: 'tank-flat20', section: 'tank', title: 'Flatten a 20 × 20 field',     // title: imperative, 48 characters at most
  goal: 'Scan a 20 × 20 cm profile at 10 cm depth and read its flatness.', level: 1,      // 1, 2 or 3
  roles: ['romp'], preset: 'pdd6', steps: ['Choose 6 MV', 'Set 20 × 20', 'Run a crossline scan'],  // steps: four at most
  hint: 'Flatness is measured over the central 80 % of the field.', learn: 'Why: ...',
  stars: ['Scan done', 'Flatness within 0.5 %', 'Under 3 minutes'] });    // what earns 1, 2 and 3 stars
BL.missions.step(id, i); BL.missions.progress(id, 0.6, '2 of 3 depths'); BL.missions.complete(id, { stars, value, unit, note });
```

- Only the **active** mission listens: `step`, `progress` and `complete` return false and change nothing otherwise, so a
  page that meets a goal by itself (a default set-up) never hands out stars. One mission is active at a time;
  `start(id)` makes it active and loads its preset (`start(id, { go: false })` only marks it); `stop()` ends it.
- A started mission is also **armed** only once the trainee has acted after the start: a pointer press, a key, a click,
  an input or a change made by the trainee (`event.isTrusted`), anywhere in the page. Before that `step`, `progress` and
  `complete` are quiet, so a page that reports its default state at once credits nothing on "Start". The event that
  started the mission does not count; a replay starts unarmed; `BL.missions.armed()` says whether it is armed; automatic
  missions are exempt. In Node, `app.click`, `app.input` and `app.fire` act as the trainee (tools/dom.mjs).
- `complete` is idempotent: the same or fewer stars in a run change nothing; more stars in the same run are kept; the
  best result (`state(id).best`) is never lowered. With no `stars` given: one star if the mission lists star criteria,
  three if it lists none. Starting a finished mission again is a replay: a new run with a fresh checklist, the best kept.
- `auto: true` (an addition) marks a mission that counts wherever the trainee is, without being started: the learning
  missions (Read your first lesson; Finish your first tutorial, three tutorials, a clean sheet; Ten in a row; Finish a
  rapid-fire round; Clear the day's review; Sit a timed paper; Pass a design challenge; Call it: five good predictions).
- Also: `state(id)` = `{ started, done, stars, best, progress, steps, active, result, note }`, `list(section, every)`
  (pathway-filtered, by level), `active()`, `get(id)`, `next(id)` (same section, then same area, then anywhere),
  `summary(list)` = `{ total, done, stars, max, three }`, `on(fn)` (events `start`, `step`, `progress`, `complete`,
  `stop`, `reset`), `reset(id)`. Saved under the store key `missions`, so the progress file carries it.

**The dock** (`ui.missionDock(section)`, `.ms-dock`, id `<section>-missions`) is added by `BL.ui.workbench` between the
page head and the controls, for the section of `presets.view` (or `missions: 'route'`; `missions: false` for none). One
line, three states: *idle* (how many are done, the next mission, Start, "All missions (n)" opening the cards);
*active* (title, step dots, "2 of 3 steps", a bar; below: the goal, the checklist ticking as `step` is called, the stars
and what earns each, a hint, "Stop this mission"); *complete* (the stars popping in, the result line, "Why it matters"
from `learn`, "Next mission", "Try for n stars", "Not now"). Below 768 px the line is one button that opens the same as
a sheet. A completion out of sight (or of an auto mission) is told in a toast with the stars and a link to the missions
page. Ids: `-start`, `-toggle`, `-body`, `-steps`, `-step-i`, `-complete`, `-stars`, `-next`, `-replay`, `-stop`, `-open`.

**The missions page** (`#missions`, `#missions-todo`, `#missions-done`, assess group): the numbers (done, stars, full
marks, streak), the mission under way (or a suggested one), then one row per area with its ring of stars, opening onto
its sections' mission cards (`ui.missionCard`). Learning pages show their missions as one line of chips
(`ui.missionStrip`): questions, tutorials, challenges.

### Predict, observe, explain

`BL.ui.predict({ id, prompt, unit, tolerance, relative, format })` asks for a number before a run ("Lock in"; a decimal
comma is fine; a typed number not locked in is taken when the result arrives). `reveal(actual)` scores it: within the
tolerance is *Well judged*, within twice is *Close*, beyond is *Some way off*, each with an icon and a word, the numbers
("You said 1.5 cm; measured 1.42 cm: 0.08 cm high (5.6 %)") and a small scale with the tolerance band round the
measured value. `tolerance` is in the unit, or with `relative: true` a fraction of the measured value (above 1 read as per
cent); with none, 10 %. A revealed prediction is counted once (`predict.stats()`, `predict.on(fn)`). Put it in the rail
or above the stage, next to the control it is about; call `reset()` when the set-up changes the question.

### Celebrate

`BL.ui.celebrate(el, 'small')` for a step done or a good prediction (one soft ring, 0.75 s); `'big'` for a mission or a
tutorial complete, or a perfect set (a ring in the star colour, a 2 px lift and twelve short sparks from `origin`, about
one second). Never for anything the trainee did not do. With reduced motion: a still outline for a moment.

### Progress, streak, places

`BL.activity.mark(kind)` records the day (questions, tutorial answers, lessons read, missions, predictions, challenges);
`BL.activity.streak()` = `{ current, today, best }` (a streak stays alive until the end of a day with nothing done).
`BL.places()` lists the simulators, set-ups, tutorials and modules opened most recently ("Recently" on the home page).

### Questions and tutorials

Practice sets show a streak chip (`#quiz-streak`; a quiet ring every five). **Rapid fire** (`#go-rapid`, route
`#questions-rapid`): twenty multiple-choice questions; a right answer is short ("Why it is right" one click away) and
moves on by itself after 1.6 s unless the trainee stays (`#quiz-stay`, any key, or the setting `#quiz-auto`); a wrong
one stops and shows the worked explanation. Every set ends with **What moved** (`#quiz-moved`): accuracy by topic before
and after (the eight that moved most), the review schedule, module progress and the longest run. Missed questions show
the answer that was chosen. The tutorial runner shows the steps done with the minutes left (`#tut-progress`), slides a
step in from the side it comes from, and ends on a completion card (`#tut-wrapup`): what was done, what was learned (the
take-away), and what to do next (the nearest tutorial, a mission on the simulator it used, questions on its topic). A
jump to the take-away without answering half the questions is not counted as a finish.

### Tour, help, shortcuts (app.js)

After the pathway is chosen, a tour of five steps (`BL.ui.tour.start()`): the navigation (the menu button on a phone),
search, then on a simulator of the pathway its set-ups, its mission dock and its results, ending on a first mission. The
page is dimmed and inert, a window is cut round the thing explained, the card traps the focus; arrow keys and Enter
move, Escape leaves; it is shown once by itself (`tourDone`). The help button in the top bar (`#top-help`; in the
navigation footer on a phone) re-opens it and the keyboard shortcuts, which `?` also opens (`BL.ui.keys`).

### A note on CSS order

`BL.addStyle` puts its rules in the document head, before the page's own stylesheet. A rule there that must override a
page rule of the same weight needs one more class (`.qz-card .opt`, `.side-foot .side-help`), not a later position.

### Apparatus, acquisition and results

On the chamber routes, Apparatus reads the active XY material and scoring arrays. Selecting a region connects its outline to its material, dimensions and cell count. Run opens Transport. The source annotation describes how histories start. Display schematic dimensions separately from coordinates used in scoring.

The bench counts each requested acquisition from its starting history. The progress strip freezes that increment on stop or completion, including any batch overshoot. Live trickle can continue to add to the cumulative dose and the exported snapshot. Separate local acquisitions, such as the water-tank scan and MR profile, use their own progress and cancellation controls.

An edited setup needs a fresh result or a visible record of which setup produced the retained result. Give an analytic curve its model name, an imported measurement its origin, and a statistical interval its uncertainty convention. Keep numerical selection available by keyboard as well as directly on the apparatus.
