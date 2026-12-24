# Beamline Lab design system

This document says how Beamline Lab looks, how its pages are put together and which rules a page has to meet. It is for
anyone who changes the look, adds a section or judges whether a page fits.

The program is built from three things. The **tokens** are named values for colour, type, space and time
(`src/styles/00-tokens.css`). The **kit**, `BL.ui`, holds the controls, frames and pictures (`src/ui.js` and a few files
in `src/mods/`). The **shell** is what stands round every page: navigation, top bar, search and display settings. A
section brings only its physics and its words.

The comment above each kit function lists its options. `DEV.md` covers files, building and testing, `DESIGN_3D.md` the
3D kit. Paths start in `lab/`.

## 1. What it should feel like

Beamline Lab should feel like a good instrument in a quiet room. The physics happens on one lit screen. Around it are
controls, numbers and text on calm surfaces. Nothing moves unless the physics moves or the trainee moves it.

These principles settle most arguments. An earlier one wins over a later one.

1. **The physics is never bent for the look.** A picture, a scale or a number shows what the model gives, with its unit,
   its uncertainty where it has one, and the limits of the model.
2. **Everyone can use it.** Nothing depends on colour alone, on a mouse, on motion or on small text.
3. **The picture comes first.** Every simulator opens on its picture, with the controls beside it and the readings under
   it. A lesson opens on its text with its figures lit where the text needs them. A reference page opens on the answer.
4. **One main action.** A page has one filled button.
5. **Colour is information.** The green accent marks the current choice and the main action. Amber on the stage means
   beam or running.
6. **Things stay where they are.** A control keeps its place, its name and its id while a run goes on, when a set-up
   changes and when the window narrows. A page that is built again keeps the focus on the same control.
7. **Use what exists.** A new component needs a reason that the present ones cannot meet.

Two words recur. **Casework** is everything outside the picture: page, cards, dock, menus. It is light or dark with the
theme. **The stage** is the picture area. It is dark in both themes, so that an image reads the same everywhere.

## 2. Tokens

`src/styles/00-tokens.css` is the only file that declares a token. Everywhere else a rule uses `var(--name)`. On a
canvas, read a token with `BL.css('--name')` and draw again on `BL.onTheme`; `BL.ui.stage` and `BL.Chart` do both by
themselves.

Dark is the base, on `:root`. The light values apply when the system asks for light and `data-theme` on `<html>` is not
`dark`, or when it is `light`.

### Casework colours

`tools/t_w1_platform.mjs` compares the casework and series tables below with the values the page ships.

| Token | Role | Light | Dark |
|---|---|---|---|
| `--bg` | the page | `#f3f5f4` | `#0b1114` |
| `--surface` | cards, panels, inputs, the dock | `#fbfcfb` | `#10181c` |
| `--surface-2` | table heads, hover, a tile inside a box | `#ebefed` | `#162127` |
| `--well` | tracks, wells, quiet fills | `#e5e9e7` | `#080d10` |
| `--raised` | menus, pop-overs, the search box; casework over the stage | `#ffffff` | `#1b282e` |
| `--ink`, `--ink-2`, `--ink-3` | text: main, secondary, quiet | `#0e1615` `#3f4b49` `#586462` | `#e9f0ef` `#b5c2c0` `#8f9d9b` |
| `--line`, `--line-2` | hairlines, quiet edges | `#dce1df` `#c2cac7` | `#1f2b30` `#2c3a40` |
| `--line-ctl` | the edge of anything that can be set | `#6e7c79` | `#667c82` |
| `--accent`, `--accent-2` | current choice and main action; its hover | `#066351` `#044a3c` | `#83d6ba` `#a6e6cf` |
| `--on-accent`, `--tint` | text on the accent; its soft fill | `#ffffff` `#d8ece5` | `#052019` `#15302a` |
| `--focus-c` | the focus ring on casework (`--focus` points to it) | `#076f5b` | `#9be3c9` |
| `--good`, `--good-bg` | passed, within tolerance | `#0a6b23` `#dcf1e1` | `#56d477` `#10301a` |
| `--warn`, `--warn-bg` | check this | `#7a5200` `#fbefcc` | `#f2bd4b` `#33270a` |
| `--bad`, `--bad-bg` | failed, out of tolerance | `#a8261f` `#f9e0dd` | `#f4887c` `#3a1613` |
| `--star` | an earned star, a finished mission | `#a87200` | `#f2bd4b` |
| `--live-ink` | a word about a live beam, on casework (declared, not used yet) | `#7d4f00` | `#f2b759` |

`--here` is the fill of the row you are on in the sidebar and equals `--tint`. `--path` and `--path-rest` draw the steps
done and still to do, and equal `--accent` and `--line-ctl`. `--overlay` is the veil behind a dialog.

### Series colours

| Token | Role | Light | Dark |
|---|---|---|---|
| `--s1`, `--s2` | first and second series: blue, orange | `#2a78d6` `#d2501c` | `#3987e5` `#d95926` |
| `--s3`, `--s4` | third and fourth series: green, magenta | `#12875a` `#b5429f` | `#199e70` `#c858b4` |
| `--grid`, `--axis` | chart grid, chart axis | `#e4e9e7` `#6e7c79` | `#1a2529` `#667c82` |

Four series is the limit. A fifth becomes a second chart or a table. On the stage the series are `--ss1` to `--ss4`,
which have the dark values above in both themes.

### Stage colours

These have the same value in both themes.

| Token | Role | Value |
|---|---|---|
| `--screen`, `--screen-2`, `--screen-3` | the picture's ground, its bars, its raised buttons | `#0b1018` `#111824` `#18212f` |
| `--screen-ink`, `--screen-dim` | text on the stage: main, quiet | `#e3eaf4` `#97a5bb` |
| `--screen-line`, `--screen-grid` | hairline and grid | `#243046` `#172131` |
| `--screen-ctl` | the edge of a control on the stage | `#6b7fa3` |
| `--screen-accent`, `--screen-accent-2` | current choice and its hover | `#83d6ba` `#a6e6cf` |
| `--screen-on-accent`, `--screen-tint` | text on the accent, soft fill | `#052019` `#17332d` |
| `--screen-focus`, `--screen-datum` | focus ring; the line that marks a reading | `#9be3c9` `#ffffff` |
| `--screen-good`, `--screen-warn`, `--screen-bad` | states | `#56d477` `#f2bd4b` `#f4887c` |
| `--lamp`, `--lamp-off` | beam on or running; off | `#f2b759` `#3a4254` |
| `--laser`, `--lightfield`, `--water` | laser line, light field, water | `#ff4d5e` `#ffe7a3` `#2f78c4` |

A menu or sheet opened over the stage carries the class `.casework`, which gives it casework colours and the casework
focus ring. `ui.menu` adds the class by itself. A menu or a number box in the toolbar of the stage takes the stage's
ground, edge and ink in both themes; `t_v4_kit.mjs` measures 4.5:1 for its words.

### More contrast and forced colours

With `data-contrast="more"`, or when the system asks for more contrast, quiet things move one step up. `--ink-2` becomes
`--ink`, `--ink-3` becomes the usual `--ink-2`, `--line` becomes `--line-2`, `--line-2` becomes `--line-ctl`, and
`--screen-dim` becomes `--screen-ink`. The focus ring grows from 3 to 4 px, and links are underlined.

The heading that takes the focus when a page opens shows a bar of the focus colour under its text, not a ring round it
(`05-base.css`); a transparent outline stays, which forced colours draw. Every other control keeps the ring.

In forced colours, a setting of some systems, the system's colours replace the program's. The accent and the focus ring
become `Highlight`, control edges and hairlines `CanvasText`, soft fills `Canvas`. A fill that carries meaning needs its
own rule there, because the browser drops backgrounds and shadows. Charts then draw in system colours, and so do the
drawings of the figures in lessons (`71-figures.css`).

### Typography

Three faces are built into the page (the files are in `src/fonts`). `--font-d`, a condensed sans face, is for headings,
buttons and labels, `--font-b`, a plain sans face, for text, and `--font-m`, a mono face, for numbers. A simulator's title and an item card's title are
set in the text face.

| Token | px | Used for |
|---|---|---|
| `--t-xs` | 12 | the smallest text there is: units, hints, group names, table heads |
| `--t-s` | 13 | secondary lines, tile labels, help, figure captions |
| `--t-m` | 14 | the default: text, controls, menus |
| `--t-l` | 16 | panel titles, the result in words, the text of the plain reading form |
| `--t-read` | 17 | the text of a lesson (the reading frame) |
| `--t-xl` | 20 | section headings, a read-out in the strip, the lead of a lesson |
| `--t-2xl` | 26 | the title of a feature card |
| `--t-3xl` | 34 | the page title; only the title of the loading screen drops to 28 at 640 px wide, and the All labs title takes `--t-2xl` at the compact tier |
| `--t-4xl` | 44 | the score of a finished question set |
| `--t-num` | 28 | the lead read-out |

Every size is a product of the text scale `--ts`, which is 1 by default. `data-text` on `<html>` sets it to 1.1, 1.25 or
1.5. New HTML text takes a token, or `calc(Npx * var(--ts))` for a size between two tokens. A bare pixel size makes
`tools/t_v4_type.mjs` fail. Canvas text scales through `BL.ui.px(n)`. The text of the figures in lessons scales the same
way. Units and symbols are never set in capitals by the style: in capitals the micro sign becomes an M, so "µSv/h" would
read "MSV/H". `tools/t_v4_pages.mjs` reports any unit or symbol that the style shows in capitals.

Weights are `--w-body` 400, `--w-num` 500 and `--w-head` 600. Line heights are `--lh` 1.5, `--lh-read` 1.65 for lessons
and `--lh-head` 1.15 for headings and numbers. Letter, word and paragraph spacing are `--ls`, `--ws` and `--para`. The
Spacing setting changes these three, `--lh` and `--lh-read`, so do not write values of your own. `--ls-head` and
`--ls-cap` are the letter spacing of headings and small capitals. Running text stops at 72 characters; the column of a
lesson is 68.

### Space, radius, elevation, sizes

Space comes in steps: `--sp-0` 2, `--sp-1` 4, `--sp-2` 8, `--sp-3` 12, `--sp-4` 16, `--sp-5` 24, `--sp-6` 32, `--sp-7`
48, `--sp-8` 64 px. Use 4 between an icon and its word, 8 between related controls, 12 between fields, 16 between panels
and 24 between regions of a page. `--gutter`, the page margin, is 16 px, 24 from 1024 px and 32 from 1680 px.

Corners are `--r-xs` 2, `--r-s` 4 for controls, `--r` 6 for cards and the stage, `--r-l` 10 for dialogs and sheets.

Elevation says what lies over what. `--e0` is a hairline ring (the dock, the read-outs, item cards, figures), `--e1` a
slight lift (cards, panels), `--e2` menus and pop-overs, `--e3` dialogs, sheets and the drawer. `--seat` and `--bezel`
frame the stage and lit plates. Do not draw a box in a box: use a heading and space.

| Size | Value | What it is |
|---|---|---|
| `--row`, `--hit` | 36 px | height of a control and its usual hit area (44 large, 32 compact); toolbar buttons are 32 px |
| `--focus-w`, `--focus-off` | 3 px, 2 px | the focus ring and its gap |
| `--side-w`, `--rail-w` | 248 px, 64 px | the sidebar open and as a rail (the rail grows with the text size) |
| `--top-h` | 48 px | the top bar, measured |
| `--tab-h`, `--sheet-h` | 0 px | the bottom bar and an open sheet, measured while they show |
| `--dock-w`, `--read-w` | 296 px, 400 px | the dock; the analysis column on a very wide page |
| `--tb-h`, `--status-h`, `--strip-h` | 44, 28, 96 px | toolbar, status line, read-out strip |
| `--wb-chrome` | 204 px | what the stage column spends beside the picture: toolbar, status line, strip and gaps |

Layers use the `--z-` tokens, from `--z-stage` (1) to `--z-skip` (300). `05-base.css` and `10-shell.css` use them
throughout. A few rules still write a number: `32-item.css`, `40-charts.css`, `60-kit.css` (the menu, its veil and the
pop-over), `68-trace.css`, `75-palette.css` and `90-display.css`. The menu, its veil and the pop-over use 76, 75 and
40; the rest, 0 to 5, only order parts inside one box.

### Motion tokens

| Token | ms | Used for |
|---|---|---|
| `--t-press` | 80 | a press; the old page fading out |
| `--t-fast` | 120 | hover and state changes |
| `--t-exit` | 140 | something leaving |
| `--t-mid` | 180 | opening, closing, the new page |
| `--t-enter` | 220 | something arriving |
| `--t-slow` | 280 | a larger move |
| `--t-draw` | 600 | a line drawing itself, a celebration |
| `--t-long` | 900 | a ring filling |
| `--t-loop` | 1400 | something that repeats |

The curves are `--ease` and `--ease-out`. With reduced motion all nine times are 0.

### The style files and how a rule wins

The style sheet is kept as files in `src/styles/`. `tools/files.mjs` joins them **in name order**, so the number at the
front of a name is its place in the cascade.

| Files | What they hold |
|---|---|
| `00-tokens`, `05-base` | tokens; elements, focus ring, helper classes |
| `10-shell`, `11-nav`, `15-layout` | sidebar and top bar, navigation, page widths |
| `20-surfaces`, `25-controls`, `30-pieces` to `33-toast` | panels and callouts, buttons and tabs, small parts, section glyphs, item cards, messages |
| `35-stage`, `40-charts` | the dark stage, charts |
| `45-home`, `46-labs`, `50-questions`, `55-linac` | pages with rules of their own |
| `60-kit`, `61-kit4`, `62-kit2` | kit parts |
| `65-workbench`, `66-panes`, `67-learn`, `68-trace`, `69-immersive` | the simulator frame, panes, the Learn menu, trace, full window |
| `70-reading`, `71-figures`, `75-palette`, `80-engagement` | reading pages, the figures of lessons, search, missions and predictions |
| `82-touch`, `90-display`, `92-phonebar` | touch and print, display settings, the bottom bar |
| `94-motion` | every keyframe, transition and animation |

- At equal weight the later file wins. To change a rule, edit it where it stands; do not add a later file to beat it.
- `BL.addStyle(id, css)` lets a section bring rules for its own drawing. Do not rely on their order: they come after the
  style sheet in `beamline-lab.html` opened directly, but before it in `preview.html` and the desktop copy. A rule that
  must win needs one more class, not `!important`.
- Prefix a section's classes with its name (`.tank-stage`). Do not restyle a kit class from a section.
- `tools/t_v4_cascade.mjs` fails on a token declared elsewhere (`--focus` on `.screen` and `.casework` excepted), a hex
  colour or a duration outside the token file, and timed rules outside `94-motion.css`. It also pins the token file by
  its sha256, so a change to a token is a change to the test. The exceptions are listed in the test with exact counts,
  and the lists may only shrink.

## 3. Layouts

### Width tiers

A page is laid out by the room it has, not by the window, because the sidebar and the display sheet take their share.
The page area `#view` carries its tier in `data-tier`: `compact` under 600 px, `medium` under 900, `expanded` under
1280, `wide` under 1700 and `ultra` above. `ui.tier()` gives it and `ui.onTier(fn)` reports a change. Use the tier for a
page's own layout; window widths are for the shell.

### The shell

| Window width | Navigation | Bars | Display sheet |
|---|---|---|---|
| under 768 px | drawer | top bar and bottom bar | along the foot of the window |
| 768 to 1023 px | drawer | top bar and bottom bar | a column of 360 px |
| 1024 to 1279 px | rail | top bar | a column of 360 px |
| 1280 px and more | open sidebar, or rail in a simulator and on All labs | top bar | a column of 400 px |

**The sidebar** (`#side`) lists Home, All labs, Continue, up to eight pinned sections, up to three recent pages, then
the nine areas with their sections. The form in use is in `html[data-side-now]`: `drawer`, `rail` or `open`. A simulator
folds the sidebar to the rail before the page is built, so the picture is drawn at the width it keeps. From 1280
px the trainee can choose, with `#side-toggle`, the backslash key or the display settings. In the rail each area is an
icon over a short word, and its list opens beside it. Home, the sidebar, the bottom bar's Next key, the search box and
the keyboard (G then C) all go to the same place when the trainee asks to continue.

**The top bar** holds these parts.

| Part | Where it shows |
|---|---|
| Breadcrumb (`#crumbs`: area, section, set-up) | everywhere; under 600 px a back arrow and the last part |
| Search (`#top-search`) | not on Home, which has its own box, nor while the bottom bar shows; with its word from 900 px |
| Pause motion (`#top-motion`) | only on a page with motion that starts by itself |
| Help (`#top-help`) | from 640 px; below that in the foot of the drawer |
| Display (`#top-display`) | everywhere; with its word from 1024 px |
| Theme (`#top-theme`) | from 768 px; below that in the display sheet |
| Progress (`#top-progress`) | from 640 px |

**The bottom bar** (`#tabbar`) shows in windows under 1024 px wide and at least 480 px high. It has five keys, each an
icon over one word. On most pages they are Home, Labs, Next, Search and Menu. In a simulator they are Controls, Set-ups,
Run, Results and Menu. Where the page's main button runs something, the middle key reads Run, is the one filled key and presses that button, so
the toolbar's own copy turns quiet; it reads Stop while a lab runs. A main button that does something else (it loads a
file, or changes one thing) lends the key its own icon and its short word (`data-short`, at most nine letters, such as
"Load"). A lab with no main button has four keys and no Run. A page with its own actions hands its bar to `ui.actionbar(el)`. Where the
page has no controls or no analysis of its own, the bar does not offer that key.

**All labs** (`#labs`) shows 42 sections, each once, as a small lit window in the rack of its area. Home is not one of
them: it is the page where the labs are found. A detail panel, or a sheet
below 1100 px of page width, gives the facts and every set-up. Each rack is one Tab stop. A filter box and the chips
All, My pathway, Pinned and Not opened yet narrow the list, and the filter is kept on Back.

**Search** (Ctrl K, `/` or `#top-search`) is one box for sections, set-ups, lessons, tutorials, questions and actions.
Results come in groups with the matching letters underlined, and each opens exactly what it shows: a question by its
own id, a lesson at the passage found. A page can add to it with `ui.palette.addSource`, `ui.palette.addAction` and
`ui.palette.setPreview`.

**Display and access** (`#display`) is a sheet, not a dialog, so that each choice is seen on the page at once. On a
phone the chosen text or button size stays in sight when the sheet is scrolled.

A window under 480 px high, such as a phone on its side, has no bottom bar, and nothing in it is pinned or sticky.

An unknown address opens a page that says so and offers search. A known page with an unknown part opens as usual and
says so in one line (`BL.unknownArg`). A reload and Back return to the same place on the page and the same control.

**Messages** (`BL.toast`) have a kind, each with its own icon: done, note and problem. A problem stays until it is
dismissed and is never pushed away unread; two messages show at most and the others wait. Escape dismisses the newest
problem. Hand the error itself to `BL.toast(e)` and it is shown and said as a problem.

### (a) Workbench: every simulator

`BL.ui.workbench(options)` makes the page of every simulator: all 31 labs stand on it. The water tank
(`src/mods/tank.js`) calls it like this.

```js
const wb = BL.ui.workbench({ id: 'tank', eyebrow: 'Beam lab', title: 'Water tank',
  purpose: 'A scanning water phantom. ...', presets: { view: 'tank', current: arg },
  stageTitle: 'Scanning tank', limits: 'The true dose is ...', about: explainer() });
root.appendChild(wb.root);
```

Copy its call and its regions. A page that opens several topics puts them in the head (`wb.topics`); the topic that is
open fills the same stage, dock and strip.

The workbench gives named regions:

| Region | What goes in | What does not |
|---|---|---|
| head | the title, one sentence of purpose, set-ups, topics | results, warnings, instructions |
| `wb.railEl`, the dock ("Set up") | everything the trainee sets before a run, in groups | results; tools that act on the picture |
| `wb.toolbar` | the main button first, then tools for the picture | settings of the experiment |
| `wb.stage` | the picture, or a few panes | tables, paragraphs, forms |
| `wb.status(text)` | one line about what the picture shows now | a result |
| `wb.tiles`, the read-outs | the few numbers the run is for, the most important first | more than about six |
| `wb.words(text)` | the result in one sentence | a repeat of the read-outs |
| `wb.panels`, the analysis | curves, tables and comparisons made from the result | controls that change the run |
| limits and about | what the model leaves out; how it works | anything needed to use the page |

Append groups to `wb.rail`, the body of the dock. Order the groups in the order of the work: what is calculated, what is
asked, what is placed, what is shown.

**Head.** It holds the area name, a 36 px lit tile, the `h1`, the set-up switcher, the Learn button and the page's own
actions. The `h1` is the section's name from `BL.meta`; a different `title` becomes a subtitle. The purpose keeps to one
line with "Show more". A page with several topics puts them in the last line of the head with `wb.topics(tabs)`. The
Learn button lists the lessons, the tutorials and the questions that teach the lab; a page with nothing related shows no
button. On a narrow head the button gives up its word, then the tile gives up its place, then the switcher its icon.

**Set-ups.** A set-up is a ready-made scenario with an address of its own, such as `#tank-pdd6`. The switcher shows its
name and place ("3 of 7") and steps with `[` and `]`. Its list has a filter and two columns above eight set-ups. Apply a
set-up through `wb.setup(arg, apply)`: it applies once for one visit and never on going Back, so the trainee's own
values are kept.

**Changed and Reset set-up.** When a set-up opens, the kit records the value of every kit control in the dock. A value
that then differs marks the set-up as changed: the switcher shows the word "changed", and "Reset set-up" offers to put
everything back. A number marks the set-up when it is entered, not at each key. A guess in a prediction box, a help
text that is open, and a value that the page moves by itself (an arc that plays) do not mark it. The mark goes when
every recorded control has the value of the set-up again. "Reset set-up" shows only where it can do its work; a page
with a state of its own gives the kit that state (`presets.state`), and a page that puts everything back each time a
set-up opens says so (`presets.restores`). It is reached by keys: Tab from the open list of set-ups goes to it. On a
phone the controls sheet has its own Reset.

**Columns.**

| Tier | Layout |
|---|---|
| `ultra` | dock 312 px, stage, analysis 400 px |
| `wide` | dock 296 px, stage with the analysis under it |
| `expanded` | dock 264 px, stage with the analysis under it |
| `medium`, `compact` | one column: stage and read-outs, dock, analysis |

The stage comes before the dock in the page at every width, so the reading order does not change. A grip between dock
and stage changes the dock from 220 to 410 px: by drag, by the arrow keys in steps of 12 px, and by a click or Enter
through 264, 296 and 360 px. The width is kept on the device.

**Stage height.** The picture gets the height that is left: the window less the bars, the head, the guide strip, the
toolbar, the status line and the read-outs. This budget is 240 px (times the text scale) to 760 px. The kit writes it
into `--stage-h` and sends `bl:stagebudget` when it changes. `ui.stage`, `ui.stage.svg`, `BL.Chart` and the 3D views
obey it. `ui.stage` stops at 720 px unless you pass `maxH`. With the controls sheet open on a phone the budget may go
down to 160 px. A picture made by hand asks `ui.stage.cap(el)` or `ui.stage.fit(el, want)`. A lab never gives its
picture a fixed height.

**Toolbar.** One row at least 44 px high. Append tools straight to it, without a wrapper, so the kit can fold them:
first the toolbar's title goes, then the end tools move into "More", then icon tools lose their words, and only then
does the row scroll. A tool that holds the focus is never put into More, and a tool whose word changes keeps its word in
sight or changes its picture and its tooltip with it. The end group is the kit's: More, Missions, Trace and Full window.
The toolbar is one Tab stop and the arrow keys move inside it, unless it holds a choice group, tabs, a list, a slider or
a box: then each tool is a Tab stop. For a toolbar outside a workbench call `ui.foldBar(el)`.

**A run.** Call `wb.busy(true, { label, value, max, stop })` at the start and as it goes, and `wb.busy(false, { say })`
at the end; or give the work to `wb.run(label, job)`. The kit then shows the amber line and lamp, moves a lost focus to
the read-outs, and says the result once; do not announce it again. A run that can be stopped turns its main button into
Stop; the button stays live. If the page has given its chart to `wb.trace({ chart })`, the kit also stores the last run
for Home. If the read-outs are out of sight, a "Results ready" button shows on the stage. The run button is marked
`aria-disabled`, never `disabled`, so it keeps the focus.

**Read-outs.** They stand directly under the stage. The lead tile is wider, with its number at 28 px; the others are at
20 px. A long value steps down in size and then wraps; it is never cut. `wb.strip.set(list, { lead })` fills them. A
number that the prediction asks for does not stand in the lead tile until the guess is made.

**Prediction.** Make the card with `const p = ui.predict({...})` and place it with `wb.predictSlot(p.el)`. It stands
where the read-outs will be until the first run, then moves to the end of the stage column.

**Panes.** When two pictures belong together, such as an apparatus and its curve, use `wb.panes([...])`. Side by side
each pane has at least 400 px, or the `min` the page gives (320 for `ui.imagePane`); otherwise one shows and the toolbar
gets a switch (the tank's reads "Tank | Curve"). Do not stack two pictures in the stage body.

**The guide strip.** One line under the head, present only while a mission or a tutorial step is under way. For a
mission it gives the title, the step and what to do next. For a tutorial it carries the step with the trainee into the
lab: the question of the step, "Whole step" for the rest, the answer box and the way back. A mission is reached from the
toolbar's end group, or from the head's first line where the page has no toolbar.

**The model's limits.** The status line says "Teaching model. Not for clinical use." Below the analysis stand one
visible paragraph of limits (`limits`) and a fold for how the model works (`about`). Where the program was compared with
published data, the Data page and the validation pages say with what, how wide the agreement is, and what stays open.

**On a phone** the Controls key opens the dock as a sheet over the lower half of the window, with the stage pinned above
it. The sheet can fold, grow taller, reset and close. At the medium tier the sheet stands at the left, 320 px wide.

**Full window** (`#<id>-expand`, key `f`) gives the stage column the whole window, with toolbar and read-outs. Controls
opens the dock over it as a solid panel of 320 px. Escape leaves.

**First view.** `tools/t_v4_fold.mjs` holds two rules for each simulator. At 1440 x 900, after the main action, the
toolbar, the whole stage and the first row of read-outs are in the window, and the stage covers at least half of the
view below the top bar. At 375 x 812 the toolbar, 240 px of picture and the lead read-out are in view together. Not
every section meets both today: 29 known failures in 6 sections (Accelerator physics 1, Monte Carlo bench 14, Detector
lab 4, Linac 2, MR physics 2 and Machine QA 6) are listed with a reason in `tools/v4_fold_known/`, and the list may
only shrink.

### (b) Reading: lessons and tutorials

A **lesson** stands in the reading frame (`BL.syllabus.readingFrame`, `70-reading.css`): the head with the title, the
lead and a line for the time left; an outline of the lesson; the text; and beside the text the blocks "what to try", the
terms the lesson defines, the questions and further links. The columns that stand side by side depend on the room and on
the text size: one (the text alone, with a Contents bar), two (text and blocks), or three (outline, text and blocks). A
larger text gives up its side columns before its measure. The text is 17 px (`--t-read`) in a column of 68 characters.
A reading line under the top bar grows as the lesson is read, and the place in the lesson is kept: Home offers to go on
from it.

**Tutorials and assignments** use the plain form: `BL.ui.reading({ id, eyebrow, title, lead })` makes a head, a text
column of at most 72 characters, and from 1100 px a column of 240 px for asides. `buildContents()` makes a Contents
button from the `h3` headings. `setSpine(items)` puts an outline of 208 px beside the text, and `setProgress` and
`setMeta` fill the reading line and the quiet line under the title.

- One idea a paragraph. Use `ui.figure` where a picture says it sooner; its caption says what to look at.
- Equations go through `ui.equation`. The next sentence defines every symbol.
- Callouts: "Key point" (`note`), "Common mistake" (`warn`), "Try it" (`tip`, with a link to a set-up). Keep to two on a
  screen.
- A page ends with one next step.

**Figures of the lessons.** Most lessons carry lit figures: curves, pictures and drawings that the program computes from
its own models when the lesson opens. Each stands where the text needs it, on a plate in the stage's colours, and has
four parts:

1. the plate: a chart, two charts side by side (one under the other on a phone), one to four pictures, or a drawing;
2. the caption, numbered "Figure n.", one to three sentences; the first says what is drawn and for which conditions,
   and where a simple model differs from published values the caption says so;
3. the button "See it in the lab", which opens the set-up that makes the figure, where there is one;
4. "In words": what there is to see, in numbers, for a reader who cannot see the plate.

No number of a figure is typed: the curve and every number of its words come from the program's own functions. Lines
that have no room for a name are named in the legend. A drawing follows the text size and the theme. The plate is made
when the lesson opens and kept, so the lesson opens faster the second time.

**The same figures elsewhere.** The Library has a Figures tab: a wall of all the plates by area, in the order of the
syllabus. A plate is made when it comes near the window and given back when it is far away, and a press opens the lesson
at that figure. On Home, the lit window shows the first figure of the lesson that comes next.

### (c) Overview, assessment and reference pages

**Overview pages** answer "what next?" before "how am I doing?". Home names one next action ("Carry on reading: <lesson>"
or "Start reading: <lesson>") on one filled button, with a quiet Continue that never repeats it. A trail of Done, Now
and Then stops shows where the trainee is. Beside it stands a lit window. It shows, in this order: the last stored run;
else the first figure of the lesson that comes next; else the lab that follows that lesson; else a plain line about what
comes next. A newcomer first meets "Choose your pathway" as rows. Labs for the pathway, pinned and recent places and the
progress by area follow; areas not started stand under a closed disclosure.

**Assessment pages** show one question or one list at a time. Build answers with `ui.choice`: rows of at least 48 px
that say "Your answer" and "Correct answer" in words. Build lists from item cards (`ui.item`). The Questions page opens
on six ways to practise as cards, each with its count; the topics are one searchable list, closed until it is asked for.
A question keeps its place: the button for the next step stands at the same spot (on a phone in the bar at the foot),
the explanation opens under the answer, and a button that was just pressed is not switched off under the finger. When the
next question replaces the last one in place, call `ui.arrive(heading, sentence)`, which moves the focus and says it once.
An assignment shows one main button at a time. A challenge has its picture, its goals and its test in the first view.

**Reference pages** put the answer first and its source beside it. Build them with `ui.page({ id, section, purpose,
tabs })`: the same head as a simulator, without a stage or a switcher, and the tabs as the head's last line. The Study
plan, Tutorials, Curriculum map, Library, Questions, Missions, Assignments, Data, About, the Validation centre and
Search are built on it.
The body holds paper panels. Every tab and every view has an address.

Pages of these kinds that use the class `.pg` share their plain look: hairlines and space instead of boxes.

## 4. Components

A kit part brings its keyboard behaviour, names, sizes, forced colours and text scaling with it. Do not make another.
Use the kit's in new work.

| You need | Use |
|---|---|
| a button | `ui.button`; `kind: 'primary'` once a page, `quiet` for tools, `danger` for what cannot be undone |
| a number in a range | `ui.slider` (it has a number box) |
| an exact number | `ui.number`; `ui.stepper` for small whole steps |
| one of two to five short choices | `ui.seg` |
| one of many | `ui.select`; the set-up switcher for set-ups |
| on or off | `ui.toggle`; `check: true` for a tick box in a list |
| controls that belong together | `ui.group` in the dock |
| a result | `ui.tile` in `wb.tiles` |
| rows and columns | `ui.table` |
| a titled block of analysis | `ui.panel` |
| one of several views in the same place | `ui.tabs`; `sub: true` for the second level, never a third |
| more detail for those who want it | `ui.disclosure` |
| what a term means | `ui.help`, an "i" button beside the label |
| one line of guidance | `wb.hint`, `ui.hint` |
| a point in running text | `ui.callout` |
| a list of actions | `ui.menu` |
| something beside the page that stays usable | `ui.sheet` |
| a question that must be answered first | `ui.modal`, rarely |
| a lesson, mission or question in a list | `ui.item`: `row` 48 px, `card` 132 px, `feature` 200 px |
| answers to a question | `ui.choice` |
| a named machine on offer | `ui.notice({ id })`, one line beside the picker, never folded |
| a message that something was done | `BL.toast` |
| many parts, one Tab stop | `ui.roving` |
| rebuilding a list without losing the focus | `ui.keepFocus(fn)` |

- A section's mark is `BL.glyph(id)`, and `BL.litWindow(id)` on a dark plate. Their source is `tools/meta/`, and
  `tools/make_meta.mjs` writes them. Other icons come from `ui.icon`.
- A table is named by its caption, its label or the heading before it. From five columns it becomes a list of records at
  the compact tier; from six its first column stays in view; a stacked table writes the unit in brackets after the
  label. A cell out of tolerance carries a word as well as a colour.
- A number box takes a decimal comma and a space between thousands. A value out of range is set to the nearest end, and
  the box says so; the message goes when code sets the box to another value. A share that is kept as 0 to 1 and shown as
  0 to 100 is read as it is shown: 45 is 45%.
- Keep the id of every control that a test, a tutorial or a link uses.
- A key goes through `ui.keys.add({ id, keys, label, run })`. It refuses a key that is taken, ends with the page, and
  puts the key in the list that `?` opens. Do not add a listener on the document.
- Anything that opens over the page registers with `ui.layers.push`, so that Escape closes the innermost first. Menus,
  sheets and dialogs of the kit do this already.
- What a page starts on its own ends with the page: hand each removal to `ui.onLeave`, and follow the size of an
  element with `ui.onSize`.

## 5. Pictures: stage kit, charts and trace

### The stage kit

| Call | For |
|---|---|
| `ui.stage(canvas, { world, label, describe, draw })` | a drawing in physical units on a canvas |
| `ui.stage.svg(svg, { label, describe })` | a drawing made in SVG |
| `ui.stage.image(host, { image, map, W, L })` | an image of values, with square pixels at a whole-number size |
| `ui.imagePane({ image, title })` | the same as a pane, with its name and window values |
| `ui.chain({ factors, result })` | a calculation written out, where there is nothing to draw |

`const st = ui.stage(canvas, {...})` returns the stage; `st` below is that object.

- Draw in centimetres or another real unit with `st.toScreen`, `st.toWorld` and `st.len`. The kit handles size,
  sharpness, theme and redrawing. Call `st.redraw()` after a change and `st.destroy()` when the page is left.
- Write with `st.text`. It scales with the text size, never draws below 12 px, and puts a dark halo round the letters.
  A drawing is laid out from the stage's own size, so its lettering stays clear on a phone.
- `st.dim`, `st.scaleBar`, `st.axis`, `st.grid`, `st.colorBar`, `st.image` and `st.isolines` draw the usual parts.
- A plain wheel scrolls the page. Ctrl or Cmd with the wheel, a pinch, and `+`, `-`, `0` zoom. `st.tools(prefix)` gives
  the buttons for the toolbar. A picture that is turned or zoomed by keys says so in its name.
- Motion that belongs to the picture runs in `st.loop(fn)` or `ui.loop(fn, { host, busy })`. These rest when the picture
  is out of view, covered or paused. A run the trainee asked for goes on computing.
- `label` is the picture's name and `describe` gives one sentence about its state now.
- A drawing that was changed while it was hidden shows the new state when it comes back.

### Charts

`BL.Chart` (`src/core.js`) draws curves. Make the chart, then give it data.

```js
const ch = new BL.Chart(el, { aspect, minH, maxH, plate, label });
ch.set({ x, y, series, marks, diff, label, empty, file });
```

- Each chart has a legend that hides series, a crosshair that reads every series at one x, zoom in x with three buttons
  ("Zoom in on the chart", "Zoom out of the chart", "Show the whole chart"), and a "Chart options" menu to copy the data,
  save a picture or show a table.
- The crosshair stands on the data's own x values, steps with the arrow keys and says each new reading once. Escape
  clears it.
- Lines that share a dash take different markers, also in the legend and in the crosshair's chip. A series with
  `dash: true`, as a stored run says it, is dashed everywhere in the chart, also as one point or as bars.
- In a series, `band` draws an uncertainty band and `bandStyle: 'bars'` makes it error bars. `diff` in the data adds a
  second panel for differences under the same x axis. There is never a second y axis.
- An axis is named with its quantity first and its unit in brackets ("Depth in water (cm)"). The unit is left out of the
  name only when it already stands there as a word of its own. An axis that counts (leaves, a fraction of a number)
  takes `whole: true`, so that its ticks stand at whole numbers only.
- On a dark stage a chart takes the stage colours and the stage height by itself. The option `plate: true` makes a still
  plot without tools, for a lit window; the figures of lessons and Home's window use it.
- A plot under 420 px wide (times the text scale) is lean: no axis titles, the unit stands on the last tick, and the
  per cent sign follows its number without a space.
- A chart without data shows its axes when the page gives both ranges, and the sentence in `empty`. Write it so that it
  says what to do.

### Trace

Trace lets a trainee walk a curve with the arrow keys. A lab asks for it with `wb.trace({ chart, datum })`. The toolbar
then has a Trace button (key `t`), and a bar under the picture gives the reading, with step buttons, a Step switch and
a table of readings near the cursor. An arrow moves by 2% of the plot, or by one point. `datum(reading)` says where the
reading lies in the picture, and the kit draws the line there. On a page with several charts Trace reads the one the
trainee last clicked or focused.

## 6. Data visualisation

- **Choose the form first.** One number is a tile. A curve against depth or position is a line chart. Values over a
  plane are an image with isolines and a colour bar. Never use a pie chart.
- **Axes.** Sentence case, the quantity first and the unit in brackets: "Depth in water (cm)". Give `unit` in the spec and
  the chart adds it. An axis has as many numbers as fit, and no more.
- **Series.** At most four. The kit gives the colours: 1, 2, 3, 4 on casework and 1, 4, 3, 2 on the stage, where the
  orange comes last because it is close to the lamp. A colour stays with its thing when another series is hidden. Text
  is never in a series colour. The kit gives a series without a dash its own; where two share one, each gets a marker.
  A picture of a flagged point uses its shape as well as its colour.
- **Model and measurement.** The model is a solid line. The measurement is dashed or has markers. Their difference goes
  in the `diff` panel.
- **Uncertainty.** A Monte Carlo or measured result shows it: a band on a curve, bars on a few points, a value in a tile
  ("± 0.4%, k = 1"). Say how many histories or readings it rests on. A Monte Carlo interval has the coverage the
  trainee chose, wherever it is shown.
- **Colour maps** come from `ui.colormap(name)`: `dose` for dose, `gray` for images, `hot`, and `seq` for light
  surfaces. `diff` is for differences on the stage and `diff-light` on casework; centre both on zero. Always show the
  colour bar with its unit. Do not make another ramp.
- **Isodose lines** take `ui.isoColor(level)` and carry their level as text. **Materials** take `ui.mat(key)`.
- **Images** keep square pixels. Scale bar and colour bar stand beside the image, not on it.
- **Marks.** Label what matters (a maximum, a field edge) with a short word. A label sits on its line and stays on the
  picture; it does not run over the axis numbers.
- **Origin.** Name the model behind a curve and the source of a measurement. If settings changed since a run, clear the
  result or name its set-up.
- **Figures in lessons** follow the same rules, and their caption states the conditions.

## 7. Motion, display settings and accessibility

### Motion

All timed styles are in `94-motion.css` and use the time tokens.

- A page change is one short cross-fade, the same every time: the old page fades out in 80 ms and the new one fades in
  over 180 ms with a rise of 6 px, and no frame shows two pages of text. It goes through `BL.swapView`, which skips the effect
  when motion is reduced or paused, on the first page, when the document is hidden, and under the first tour. A slow build
  does not switch the next change off: the old page stays on screen until the new one is built. The shell stays live
  during it.
- Motion that starts by itself must be able to pause. A picture that uses `st.loop` makes the "Pause motion" button show
  in the top bar.
- The run line, the lamp and the landing of the read-outs move only while a calculation runs or ends. With reduced
  motion, with the system's setting, or with Pause motion, each has a still form.
- With reduced motion nothing slides or fades, `ui.reduced()` is true, and a simulation goes to its result. A
  celebration becomes a still outline. The curve of Home's window draws itself once, and not under reduced motion.
- Nothing flashes, plays sound or moves to draw attention.

### The first run

A trainee with an empty store chooses a pathway and meets a tour of four cards. It ends on the main button of a real lab, named by
the word that button shows (Run, Scan or Run scan), and pressing that button ends it. It ends too when the page changes under it, and it finds its place again when the window
turns.

### Display settings

Display and access has twelve settings. Each acts at once, is stored on the device, and puts its attribute on `<html>`.
`src/page.html` applies the stored values before the first paint.

| Setting | Attribute and values | What it must reach |
|---|---|---|
| Theme | `data-theme`: none (system), `light`, `dark` | all casework; the stage stays dark |
| Text size | `data-text`: 100, 110, 125, 150 | every word, also in charts and pictures |
| Spacing | `data-space`: `standard`, `roomy` | lines, letters, words, paragraphs |
| Control size | `data-size`: `standard`, `large`, `compact` | every control through `--row` and `--hit`; compact only with a mouse or trackpad |
| Contrast | `data-contrast`: `standard`, `more` | quiet text, lines, the focus ring |
| Motion | `data-motion`: `system`, `reduce` | styles, page changes, simulations |
| Pause motion | `data-motion-paused` | motion that starts by itself |
| Words beside icons | `data-labels`: `on` | every icon-only button (its short word is `data-short`) |
| Chart marks | `data-marks`: `auto`, `always` | a marker on every series |
| Colour map | `data-map`: `standard`, `even`, `grey` | the maps `dose`, `hot` and `seq`; never the data |
| Sidebar | `data-side`: `auto`, `open`, `rail` | the navigation from 1280 px |
| Single-key shortcuts | `data-keys1`: `off` | all keys without Ctrl; Escape, Enter and arrows still work |

A page that uses tokens, the kit and `BL.ui.px` follows them without code. A fixed height round text breaks this.

### Accessibility rules

The tests are in `tools/`.

| Rule | Held by |
|---|---|
| Control edges and the focus ring reach 3:1 on `--bg`, `--surface`, `--surface-2` and `--well` in both themes | `t_w1_platform.mjs` |
| Light series colours reach 3:1 on the same grounds, and the pairs most easily confused stay apart for red-green colour blindness | `t_calm2_a11y.mjs` |
| No HTML text below 12 px, none cut, no sideways page scroll, one `h1`, targets of at least 24 x 24 px | `t_v4_pages.mjs` |
| The shell's controls are at least 36 px in one direction on a phone | `t_v4_pages.mjs` |
| Nothing with the focus lies under a bar or a sheet | `t_v4_pages.mjs` |
| The frame (top bar, sidebar, bottom bar, sheets) and what opens over a page have no control without a name, no field without a label, no repeated id and no skipped heading level, and in the walks the focus is on a visible element at every key press | `t_v4_access.mjs` |
| Text can be spaced out without being cut or overlapping | `t_v4_pages.mjs --spacing wcag` (it lists, it does not fail) |
| A unit or a symbol is never shown in capitals | `t_v4_pages.mjs` |
| A new page puts the focus on its `h1` and says its name once; a set-up change keeps the focus | `t_calm2_a11y.mjs` |
| Back and Forward return to the same place and the same control | `t_v4_nav.mjs` |
| A page that builds its dock or itself again keeps the focus on the same control | `t_v4_settle.mjs` |
| Every stage and chart canvas has a name; the number of unnamed canvases made by hand may only fall | `t_calm2_canvas.mjs` |
| A chart has a summary in words, a data table and keyboard zoom | `t_calm2_a11y.mjs`, `t_v4_chart.mjs` |
| Every figure of a lesson has axes with names, a caption and its words | `t_v4_figures.mjs` |
| Motion can be paused and reduced | `t_calm2_a11y.mjs`, `t_motion_setting.mjs`, `t_v4_motion.mjs` |
| The toolbar's keys, the set-up switcher and the run state work from the keyboard | `t_v4_workbench.mjs`, `t_v4_settle.mjs` |
| Sheets open and close by keyboard and give the focus back | `t_v4_display.mjs`, `t_v4_kit2.mjs` |
| The bottom bar's keys have a size, a name and a word that is not cut | `t_v4_phone.mjs` |
| A page that is left leaves nothing in memory | `t_v4_memory.mjs` |

With `--all`, `t_v4_pages.mjs` runs at five window sizes from 1440 x 900 to 320 x 640 in dark and at two in light. It
measures targets in the first view. Known faults are in `tools/v4_pages_baseline.json`; a new one fails.

Aim for text at 4.5:1 or more, and for large text and for lines and marks that carry meaning at 3:1 or more, in both
themes. Computed from the tokens, `--ink-3`, the quietest text, is at least 5.0:1 on the four casework grounds, and
`--screen-dim` at least 6.4:1 on the stage grounds. No test holds these two values.

Some rules rest on review rather than a test:

- One place speaks. Say things with `ui.announce(text)`, or `ui.announceResults(text)` for a result someone is waiting
  for. Both use `#announcer`. Do not add `aria-live` or `role="status"` to a page; some sections still have their own.
- Prefer `aria-disabled` with a reason to `disabled` for a button that may hold the focus.
- Colour never stands alone. A state has an icon and a word; a series has a dash or a marker.
- What a drag does, keys or a number box can do too.
- `h2` for a region, `h3` for a block in it. The kit mends a skipped level under its own headings.

**Not tested.** The speech of a screen reader: the tests read roles, names and the announcer's text, and do not listen.
Nor do they cover real browser zoom, voice control or switch control. They run in one browser engine, with
touch and forced colours emulated. This document claims no conformance with an accessibility standard. The About page
has a page on accessibility that says what was tested, what works and what does not yet.

## 8. Words on the screen

- **Say what a thing is.** "Field size, X (cm)", not "X". "Run the scan", not "Go".
- **Sentence case** everywhere. The style sheet makes the capitals of small group names.
- **Numbers** are in the mono face, with a real minus sign, and right-aligned in tables. A no-break space joins a number
  to its unit: "1.5 cm". The per cent sign follows its number with no space: "35%". Give no more figures than the result
  supports.
- **Symbols and units keep their case**, also in a heading set in capitals. Use `span.sym` where the kit has not.
- **Buttons are verbs**: Run, Stop, Check, Reset set-up. A control keeps its name while it works. A button whose word
  changes with the state is one button, so the way back is the same button ("Show FLAIR", then the reverse).
- **The purpose and the result** are full sentences: "The dose is highest at 1.5 cm."
- **A figure's caption** says what is drawn and for which conditions in its first sentence, then what to notice.
- **Errors and empty places** say what happened and what to do next.
- **Tone.** Calm and direct, in the second person and the present tense. No exclamation marks, jokes or emoji.
- Australian spelling (ionisation, centre, colour). Explain an abbreviation at its first use on a page.

## 9. Missions, predictions and progress

The reward is getting better at the physics. Nothing is given for what the trainee did not do.

### Missions

A mission is a small goal on one section with up to three stars. `BL.addMission` registers it.

```js
BL.addMission({ id: 'tank-dmax', section: 'tank', title: 'Measure dmax of a 6 MV beam', level: 1, preset: 'pdd6',
  goal: '...', steps: ['...'], hint: '...', learn: '...', stars: ['...', '...', '...'] });
BL.missions.step(id, i); BL.missions.progress(id, 0.6, note); BL.missions.complete(id, { stars, value, unit, note });
```

- Only the active mission listens, and only after the trainee has acted since the start. A page whose first state
  already meets the goal gives nothing.
- `complete` may be called again. The best result is kept.
- Finishing ticks no step. Only `BL.missions.step` does (`tools/t_w2a_steps.mjs`).
- Starting puts every control back to the mission's set-up. `node tools/t_w2a_start.mjs --only <section>` checks a
  section.
- `auto: true` marks a mission that counts without being started.
- A prediction a mission asks for cannot be copied from another page.
- Write the title as an instruction and keep the steps few. `learn` says afterwards why it matters.

The workbench adds the Missions button and the guide strip by itself. A tutorial step that sends the trainee to a lab
uses the same strip through `ui.guide.set({ lab, title, n, of, body, action })`.

### Predict, then look

`ui.predict({ id, prompt, unit, tolerance })` asks for a number before a run. `reveal(actual)` then shows how close it
was: in words, in numbers and on a small scale. Within the tolerance it says "Well judged", within twice "Close", beyond
that "Some way off". `relative: true` reads the tolerance as a fraction of the result; without a tolerance it is 10%.
Call `reset()` when the set-up changes the question. `ui.predictMark(chart, { x, y })` puts the guess on the chart. Ask
one thing, where a wrong guess teaches something.

### Celebration and progress

`ui.celebrate(el, 'small')` marks a good prediction, and a mission finished or a goal met for the first time. The kit
does both by itself. `'big'` is for a finished tutorial and a question set with every answer right. A step shows its
tick and nothing more. Stars, streaks and bars always come with their number. A share of the syllabus that is above 0
shows at least 1%.

Work done in two windows is kept. The store lays only the entry that this window changed over what the other window
saved, so a lesson keeps every mark from either window and a visit its longer stay. A page that keeps a record of many
items, such as the tutorials and the assignments, names the item it changed (`BL.store.set(key, record, id)`).

## 10. Names that are gone

| Gone, or not for new code | Use |
|---|---|
| the style files `84-instrument.css`, `86-calm.css`, `88-calm2.css` | the file of the component |
| the section titles "Syllabus" and "Bench" | "Home" and "Monte Carlo bench" (their routes are still `home` and `bench`) |
| `BL.card` for controls, for results | `ui.group`, `ui.panel` |
| `BL.field`, `BL.seg`, `BL.readout` | `ui.number` or `ui.slider`, `ui.seg`, `ui.tile` |
| a page head and set-up buttons made by hand | the workbench head and its switcher |
| own code for canvas size, pixel ratio and theme | `ui.stage` |
| own dose ramps, own contour lines | `ui.colormap`, `ui.contour`, `st.isolines` |

The `BL.` functions on the left still work, because older pages use them.

## 11. Checklist for a new or changed page

**Structure**

- The page uses `ui.workbench`, `ui.page` or `ui.reading`, and nothing of its own for the head.
- There is one `h1` and one filled button, and each thing is in its region (section 3).
- Each set-up has its own address and applies through `wb.setup`. "Reset set-up" works (section 3, Changed and Reset
  set-up).
- Stages, charts and loops end when the page is left, and so does everything the page started on its own.

**Look**

- Colours, sizes, times and layers are tokens. There is no `!important`.
- It looks right in light, dark, more contrast and forced colours.
- It works at 1440, 1024, 768, 375 and 320 px, and with the display sheet open.
- At 150% text with roomy spacing nothing is cut and nothing overlaps.

**Picture and numbers**

- The stage and the lead read-out are in the first view, also on a phone.
- Every axis, number and colour bar has its unit. Uncertainty is shown where there is one.
- No more than four series, and they can be told apart without colour.
- The limits of the model are stated. A page that offers a named machine shows `ui.notice`.

**Use**

- The whole page works from the keyboard, and the focus is always in sight.
- Every picture has a name and a sentence about its state. A result is said once.
- Motion that starts by itself can be paused.
- The words follow section 8.

**Tests**, run in `lab/` after `node build.mjs`

- `node tools/t_v4_type.mjs`, `node tools/t_v4_cascade.mjs`, `node tools/t_w1_platform.mjs`
- `node tools/t_v4_pages.mjs --only <route>`
- for a simulator, `node tools/t_v4_fold.mjs --only <section>`, `node tools/t_v4_settle.mjs`,
  `node tools/t_v4_memory.mjs --routes <route>` and `node tools/t_w2a_start.mjs --only <section>`
- for a lesson with figures, `node tools/t_v4_figures.mjs --only <lesson id>`
- `node tools/t_calm2_canvas.mjs` and the section's own test
