# Beamline Lab: user guide

Beamline Lab is an offline teaching simulator for medical physics trainees in three pathways: radiation oncology,
diagnostic imaging, and health physics and radiation safety. It is not a medical device and it is not
for clinical use: do not use any number from it to plan, check, calibrate or deliver a treatment.

## Installing

**Beamline Lab Studio for Windows x64.** Run `Beamline-Lab-Studio-Setup.exe` to install for your Windows
account. You can also run `Beamline Lab Studio.exe` from the complete `win-unpacked` folder. Keep the
other files beside it. This build is unsigned. Windows may display a warning. The application includes
everything it needs to work offline.

Studio keeps a separate learning record in your Windows profile. Save a progress file in the old edition,
then open **Settings and help → Save or load progress** in Studio. Review the file before importing it.
Save your current record first if you want to keep a copy of both. Removing Studio leaves your learning
record in place.

**Earlier Windows launcher.** Run the setup file, `BeamlineLab-Setup-` followed by the version number and `.exe`. Setup shows the
licence, installs for your Windows user only (no administrator rights) and adds shortcuts and an entry under Settings >
Apps. Beamline Lab then opens in its own window using Microsoft Edge. The setup program is not digitally signed, so
Windows may warn you.

**Any modern browser.** The whole program is one HTML page; nothing needs installing. It keeps its own record, separate
from the installed app window.

Removing the earlier Windows launcher from Settings > Apps can also remove progress stored with it.
Save a progress file first.

## Finding your way in Studio

Pick a picture on **Home** and use the large button to open that view. Use the left and right arrow keys
to move between previews. The gallery follows your training pathway. **Settings and help → Training
pathway** lets you show every section or choose a specialty. Your progress carries over.

- **Labs** searches for sections and individual set-ups. Pin the ones you use often. **Detailed catalogue**
  opens the full directory.
- **Study** continues your next lesson or opens the syllabus, tutorials and study overview.
- **Practice** opens questions, exams, missions, cases and assignments.
- **Controls** opens the settings for the current experiment. **Results** opens its analysis and tables
  when available. **Information** explains the task. Open **Model & limits** for assumptions.
- In a 3D view, drag to rotate. The **View** menu selects a camera position where available. Use **Save**
  for a picture or a recording in views that support it. The **Tools** menu holds additional actions.
  **Ctrl+K** searches the full application. **Alt+Left** goes back.

Studio adds the CT volume, treatment plan, MR spins and machine geometry to the four views described
for the browser edition. On systems without 3D graphics, the CT image, detector projections and analytical
geometry views remain available. Equipment drawings and animations are teaching illustrations.

### Inside the treatment room

Choose **Treatment room** on Home, open the room and select **Explain**. You can move through the
three views in order or select a step. **Listen** plays a local recording and highlights each
sentence. **Stop** ends playback. The full text is always available.

1. In **Beam**, move the gantry slider. Watch the beam path change around the isocentre. The light
   shows the field geometry even when the room status says the beam is off.
2. In **Leaves**, drag the close-up or use the arrow keys to see how opposing pairs shape the opening.
   Use **Opening** to move them slowly. If your setup uses only jaws, the example fits leaves around
   the same teaching target.
3. In **Field**, change the margin. Compare the target with the stepped opening and the enclosing
   rectangle. The areas are measured at the isocentre. An opening area alone cannot determine dose.

**Back to room** or **Esc** restores the original setup. Previewing an angle or margin does not
change your saved settings. **Ask a question by voice** is optional and uses a paid online service.
Read [the voice guide](../lab/desktop/VOICE.md) before enabling it.

The following sections describe the shared learning material and the browser edition's navigation.

## First run

The page first asks you to choose your pathway: "Radiation oncology medical physics", "Diagnostic imaging medical
physics", "Health physics and radiation safety" or "Show me everything". The choice is kept on this device only. Change it
later from the pathway button in the top bar, which also has "Show every section" (the sidebar's switch for the same
thing is called "Show all sections"). Some material was written first for radiation oncology: check a module marked as
shared against your own framework.

A tour then runs once; Escape or "Skip the tour" leaves it. Help > "Take the tour" runs it again.

## Finding a lab

A section of the program is a simulator, a lesson set, the question bank or a reference page. There are 43 in nine areas,
from Learn to Reference. All of them but Home are called labs here.

- **Home** shows "Today" (the next step), "Your last run" with a link back to that set-up, "Labs for your pathway",
  Progress, "Pinned and recent", "Due soon" and, for a newcomer, "A first hour". Its lit window shows the first figure of
  the lesson that comes next, or the lab that follows a lesson without a figure. A lesson you read to the end stands under
  Done. "Now" offers the next lesson you have not read.
- **The sidebar** lists the areas; choose one to see its sections. It shows your pathway's sections unless "Show all
  sections" is on; All labs shows all 42. Pin a section with its pin button (Home, All labs) or `.`. A wide window shows
  a full list, folding to a rail of short names on a lab and on All labs. On a narrow one the menu button opens a
  drawer. `\` folds or unfolds a wide sidebar and opens the drawer on a narrow one.
- **All labs** lists every section by area. Use "Filter by name" or the chips All, My pathway, Pinned and Not opened yet.
  Choose a tile to open the section. The set-up count on a tile lists its set-ups; on a wide window a panel beside the
  tiles describes the one in focus.
- **Search** finds labs, set-ups, lessons, questions and actions. Open it with `Ctrl+K` (`⌘ K` on a Mac), `/`, or the Search
  button. Start with `>` for actions, `@` for set-ups, `#` for lessons or `?` for questions. The Search page keeps your
  words in the address.
- **Learn** is a button on the head of every lab. It lists the lessons, tutorials and questions that belong to that lab.
- A reload keeps your place on the page. An address that does not exist opens "Page not found" with the
  nearest matches or good places to go.

## Lessons and figures

A lesson has an outline at the left, the text, and beside it what to try, the terms the lesson defines, its questions and
further links. On a phone the outline is behind the Contents button. The lesson keeps your place, and Home offers to go
on from there.

Most lessons carry lit figures: 170 of them in 104 lessons. A figure is a curve, a set of pictures or a drawing. The
program computes it from its own models when the lesson opens, so no number in it is typed. Each figure has a caption
with its conditions, the same in words for a reader who cannot see it and, where there is one, a link into the lab that
shows it live. Where a simple model differs from published values, the caption says so. A drawing follows the text size
and the theme.

The Library has a third tab, **Figures**: every figure of the lessons on one wall, by area, in the order of the syllabus.
Use the search or the area to narrow it. A press opens the lesson at that figure.

## A set-up, a run and a result

The simulators share one layout. The stage (the picture or chart) comes first, "Set up" holds the controls beside
it, the "Read-outs" strip sits under it, "Analysis" shows the result, and "About this model and its limits" is at the
foot. The Monte Carlo bench has an Experiment list instead of the set-up switcher, and the Detector lab and Machine QA
use tabs. Only the tables and cases of the Detector lab and the worksheets and checks of Machine QA draw no picture on
the stage. Each test of Machine QA, each experiment of the Detector lab and of the Chamber lab is a
set-up with its own address.

- A **set-up** is a ready-made starting point. The button beside the title names the current one ("2 of 7"). Use Previous
  set-up and Next set-up, or `[` and `]`. A set-up replaces the controls, not your results. A "changed" mark shows from
  your first change and goes when every control has the set-up's value again. "Reset set-up" puts the controls back. It is
  not offered on MR and PET, which record no control, and in Survey and field lab it keeps your readings and runs. A guess
  typed in a prediction box is not a change.
- **Run** is the main action (`Ctrl+Enter`); the water tank's button is "Run scan", and it becomes "Stop" while the scan
  runs. The status line reads Ready, Running and Done, and carries the chip "Teaching model. Not for clinical use."
- **Trace** (`t`) reads values off a chart under a crosshair; arrow keys move it. A chart's menu offers "Show the data as
  a table".
- **Full window** (`f`) gives the stage the whole window and moves the controls to a "Controls" panel. Escape leaves it.

**Predict first.** Some set-ups ask for a guess. Type it and press "Lock in". After the run the page shows it beside the
measured value as "Well judged", "Close" or "Some way off".

**Missions** are short goals with up to three stars. Open "Missions" on a simulator's toolbar, or from Help. Start puts every
control at the mission's set-up, and a mission only credits what you do after you press it.

**Tutorials** are guided practicals with a check or a model answer at each step. A step comes with you into the lab: its
question stands in a strip at the top, and the way back is one press away. "Start again" asks before it erases your
answers. **Assignments** show one main button at a time (open the experiment, record the results, then the discussion)
and end with a written answer to compare with a model answer. A **challenge** has its picture, its goals and "Test the
design" in the first view.

**Questions** starts with a review of what is due, or with Quick ten. Cards follow: Rapid fire, By level, Worked problems,
Written answers and Calculation drills, and Quick ten when something is due. Some cards show a count, such as "Five
problems". Timed papers have their own part of the page. A paper you are running waits, with its clock stopped, while you
open another way. The topics are one searchable list. A result says what to practise next. In worked problems each box
names the quantity it is for. A wrong answer returns after 1, 3, 7, 16 and 35 days as you keep getting it right. `A` to
`D` (or `1` to `4`) answers and `Enter` moves on.

**Timed papers and orals** are practice in the style of the ACPSEM and ABR examinations, with standard time, 1.25 times,
1.5 times or untimed. A timed paper gives no feedback until it is handed in. Press "Hand in" (a note appears if questions
are blank; press it again to finish anyway), or wait until the clock reaches zero. They are not official papers and do not
predict a result.

**The study plan** (under Learn) builds a timetable and ticks an item only when you finished it. Import a supervisor's
plan file on the Plan tab, or choose "Save calendar file (.ics)" to get reminders from your own calendar.

## Limits of the models

The simulators run real calculations in the page and show their statistical uncertainty. A difference smaller than it
is no difference. Help > "About this program and its limits" leads to the full Limits page and a validation report. The main points:

- The Monte Carlo engine works on a two-dimensional slice, so small-field doses will not match a
  three-dimensional field.
- The plain water of the brachytherapy bench is 14 cm across and lacks scatter from beyond it, so a ratio to it is not
  exactly the ratio to the published TG-43 data.
- The beam models are generic, matched to published data, not any one machine's.
- There is no patient anatomy, no commissioning and no uncertainty budget for any treatment.

## Reference and planning pages

- **Data** keeps its three look-ups under tabs. Each has a chart and the same values in a table. The formula sheet and the
  sources stand below them.
- **Uncertainty and statistics** has nine pages. Each opens on its picture, with the numbers beside it.
- **About and validation** says in its first view what the program is and what it is not. Its Accessibility page says what
  was tested, what works and what does not yet.
- **Validation centre** shows how the whole set of benchmarks stands, then the one you chose. The comparison rows on the
  Data page come from the same register, so the two cannot differ.
- **Study plan** (under Learn) starts with one sentence and one button. A plan that exists shows its figures, the plan,
  and what is due.

## Values corrected since 3.0.2

If you learnt or quoted a value from 3.0.2, check these. The changelog lists the full set.

- The histogram of the Planning system in per cent of the prescription was scaled twice. It is right now.
- The dose-averaged LET at the end of a proton's range was up to 80% wrong in the last millimetres. It is right now.
- The iridium-192 room of Shielding design was 1000 times too strict. Its example now needs 3.0 tenth-value layers, not 6.0.
- Behind 1 cm of lead the bench reads 30.6% of a 662 keV beam, not 28.4 to 28.6%. The lead tutorial and the first assignment follow the bench now.
- In the Leaf collimator, rows are counted from 1 everywhere. A row number you noted from a slider in 3.0.2 is one higher now.
- In a column head, "µSv" showed as "MSV". Units are now set as written.
- The world average dose from natural sources is now about 3.0 mSv a year (UNSCEAR, A/79/46, 2024), not 2.4 mSv.
- Many lessons, practicals, worked questions and choice questions were corrected. If you noted an answer from the old
  question bank, work the question again.

## Display and access

Open "Display and access" from the top bar's Display button, the foot of the sidebar, or search. Each change applies at once
and is kept on this device. "Reset to defaults" undoes them all. It is a column beside the page on a wide window and a
sheet from the bottom on a narrow one. Escape closes it.

| Setting | Choices | What it does |
|---|---|---|
| Theme | System, Light, Dark | The stage stays dark. |
| Text size | 100, 110, 125, 150% | Every word, chart label and picture label. |
| Spacing | Standard, Roomy | Lines, letters, words and paragraphs. |
| Control size | Standard, Large, Compact | Compact needs a mouse or a trackpad. |
| Contrast | Standard, More | Stronger edges and text. It also follows the system. |
| Motion | Follow the system, Reduce | Reduce shows each result at once, with no travel. |
| Pause motion | switch | Stops every moving picture. |
| Words beside icons | switch | Names the buttons that show only an icon. |
| Chart marks | Automatic, Always | Markers and dashes on every series, not colour alone. |
| Colour map | Standard, Even steps, Grey | For dose and image maps. The data do not change. |
| Sidebar | Automatic, Open, Rail | From 1280 px wide. Automatic folds it in a lab and on All labs. |
| Single-key shortcuts | switch | Keys such as `/`, `?` and `r`. |

## Studio views

Open Search with **Ctrl+K** and type **Studio** to go straight to any of the four views.
If you already have that view open, the shortcut keeps your current settings.

**Studio** adds lighting, materials and surface detail. On a computer with hardware graphics it starts
when the view comes into sight. You can use the controls while it loads. Press **Studio** again to
return to Classic. Each view remembers that choice until you reload the page. On a small screen,
look for the stacked layers icon or open **More tools**.

| Where to look | What to try |
|---|---|
| Treatment machines → 3D room | Turn the gantry and compare the laser lines with the beam’s-eye inset. Switch lighting halfway through to inspect the same position. |
| CT → Room | Turn the view to look into the bore. The clear front cover lets you see the tube and detector. The amber slice is exaggerated in thickness for visibility. |
| Proton and ion lab → Tracks in 3D | Choose the particle and energy, then press **Run**. The tracks lie in the plane followed by the model. Height shows energy deposited in the water. The stand and source guide are visual aids. |
| Water tank → Detector | Choose a detector and orientation, then select **Explore the sensitive volume**. Rotate the model or use the three projections. Each dot marks one equal-weight sample. The dots are enlarged for visibility. |

Studio uses the copy of Babylon.js inside the page and needs no internet connection.
With software graphics, the room and track views start in Classic. You can still try Studio.
If it cannot start, keep using Classic. Without WebGL 2, the lab keeps its existing diagrams or
image controls, and the water tank offers the three interactive projections.

## Keyboard

`?` lists every shortcut. `g` then `h`, `l` or `c` goes to Home, All labs or Continue. `r` and `Shift+r` move between the
parts of a lab. `.` pins or unpins a lab.
Escape closes the top layer. Every page offers "Skip to main content"; a lab adds "Skip to the stage", "Skip to the
read-outs" and "Skip to set up". With "Single-key shortcuts" off, `Ctrl` keys, Escape and the arrow keys still work.
Each page change moves the focus to the page heading.

## Phone and tablet

Below 1024 px of width a bar of keys sits at the foot. On a page it holds Home, Labs, Next, Search and Menu. In a lab it
holds Controls, Set-ups, Run, Results and Menu; Run becomes Stop during a run, and Controls opens a sheet. Menu opens
the sidebar as a drawer. In a window shorter than 480 px there is no bar; the top bar's menu and search buttons return.
Below 640 px the top bar has no Help button: Help is "Help and shortcuts" at the foot of the Menu drawer.

## Keeping and moving your progress

Progress is kept in the browser on that device and saves as you work. Help > "Your progress file" lets you:

- "Save progress file", a `.json` file you can keep, hand in or open elsewhere, or "Copy to clipboard" or "Show the text";
- tick "Include my own measured data in the file" to add your measurements; a name typed in "Your name or trainee ID
  (optional)" goes into the file unless you untick "Put my name in the file";
- "Look at a file" or "Look at the pasted text", which show what it holds and change nothing;
- "Import the file…" or "Import the pasted text…", which replace everything saved on this device after you confirm;
- "Erase progress on this device", which cannot be undone.

A file holds your Display and access choices but not your last run or the log of pages opened. It can be edited by hand,
so it is not proof of who did the work.

Work done in two windows is kept: a window saves only what it changed, and the lessons done and pages visited in both are
joined. Your own measurements are not uploaded and are kept only until you leave or reload the page unless you tick "keep
on this device". Use phantom or QA data, not patient data.

## Working offline

The single-file browser edition makes no network calls. The Windows application bundles the lessons,
models and recordings locally. Opening an external reference requires confirmation. Only a configured
and approved live voice question uses the online tutor. Keep personal and clinical details out of it.

## What has been tested for access

The last full check was made on 24 December 2026, after the pages had been rebuilt, by a script in desktop Edge. It looked
at 46 pages in the dark and the light theme and at widths down to 320 px: the order and the visibility of the keyboard
focus, names and headings, the contrast of text, the size of targets, wider text spacing, motion, and Windows contrast
themes. The results stand on the Accessibility page (About and validation). Two points fall short: with wider text spacing
the lowest part of a picture or a chart is cut on some pages, and in narrow windows the focus is sometimes under another
part of the page.

Not tested: screen readers, speech recognition or switch access, real phones and tablets, browsers other than Edge, the
browser's zoom at 200% and 400%, equations as MathML, charts as sound, and how the colour maps look to people with
colour-vision differences. The program claims no conformance with any standard.

## Troubleshooting

- **A red notice says "Your progress is not being saved".** The browser refused storage (it may be full, blocked, or a
  private window). Work is kept only until the window closes. Use "Save a progress file" in the notice.
- **Edge is missing.** The installed program opens your default browser instead, which then holds your progress
  separately from any Edge window. Export and import to move it.
- **"The program file is missing. Reinstall Beamline Lab."** Run setup again.
- **Setup says to close Beamline Lab.** Close the window, then run setup again.

Beamline Lab is open source: see LICENSE and LICENSE-CONTENT.md in the repository.
