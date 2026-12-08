# Beamline Lab: user guide

Beamline Lab is an offline teaching simulator for medical physics trainees in three pathways: radiation oncology, diagnostic imaging, and health physics and radiation safety. It is a study aid. It is not a medical device and it is not for clinical use: do not use any number from it to plan, check, calibrate or deliver a treatment.

## Installing

**Windows setup.** Run `BeamlineLab-Setup-2.0.exe`. Setup shows the licence, installs for your Windows user only (no administrator rights), adds Start menu and desktop shortcuts, and adds an entry under Settings > Apps for removal. Beamline Lab then opens in its own window using Microsoft Edge. The setup program is not digitally signed, so Windows may warn you before it runs.

**Any modern browser.** The whole program is one HTML page. Open it in the browser; nothing needs installing. A page opened this way keeps its own record, separate from the installed app window.

Removing the program from Settings > Apps also removes the progress saved in it. Save a progress file first (see "Saving, moving and erasing progress").

## First run

On first opening, the page asks which pathway you are training in. Choose one, or choose "Show me everything". Your choice sets which sections, modules and questions you see first, and you can change it at any time from the pathway button at the top, or turn on "Show every section". Some material was written first for radiation oncology. Where a module is marked as shared, check it against your own framework before relying on it for an examination.

A five-step tour then runs once: the navigation, search, a simulator's set-ups, missions and results. The Help button at the top brings it back, with the keyboard shortcuts.

## Finding things

- Press `/` to search lessons, tutorials, simulators and questions.
- Press `Ctrl+K` to jump to a section, set-up, tutorial or module.
- The questions page has its own search of question stems.
- The navigation groups sections by area.

## Simulators and their limits

The simulators run real calculations in the page and show their statistical uncertainty. Change one control at a time and watch what moves. A difference smaller than the stated uncertainty is no difference.

Each simulator has a panel, "About this model and its limits". The About page has a full Limits page and a validation report, including three checks you can run yourself. The main points are:

- The Monte Carlo engine works on a two-dimensional slice, so field-size effects and small-field doses will not match a three-dimensional field.
- The beam models are generic, matched to published data. They are not any one manufacturer's machine or department's beam.
- There is no patient anatomy, no commissioning and no uncertainty budget for any treatment.

## Missions, practicals, questions and papers

- **Missions** are short goals with up to three stars. Start one from a simulator's mission dock, or open the Missions page from the Help menu. A mission only credits what you do after you start it. Some learning missions count wherever you are.
- **Tutorials** are guided practicals on one simulator, with a numeric check or a model answer at each step. **Assignments** send you to a simulator for readings and end with a short written answer that you compare with a model answer.
- **Questions** offer a quick ten, rapid fire, questions by level, worked problems, written answers and calculation drills. Anything you get wrong comes back for review after 1, 3, 7, 16 and 35 days as you keep getting it right.
- **Timed papers and orals** are practice in the style of the ACPSEM and ABR examinations: a written paper, multiple-choice blocks and oral-style prompts. There is no feedback until the end, and a paper is handed in when the clock reaches zero. They are not official papers, they do not predict a result, and their length and timing are this program's own choices. You mark your written work yourself.

## The study plan

Under Learn, "Study plan" builds a timetable from your pathway, start date, target dates, hours a week and study days. It adds revision and mock papers before an examination and a short weekly review. The program ticks an item only when the lesson was read to its end, the tutorial or assignment was finished, or ten questions of a topic were right at your latest answer. You can tick or move any other item yourself. Your supervisor may send a plan file; import it on the Plan tab. Save a calendar file (.ics) to get reminders from your own calendar. The program makes no network calls, so it cannot email or text you.

## Saving, moving and erasing progress

Progress saves automatically in the browser on that device. It stays there until you export it. The Progress file page (Help menu, or About) lets you:

- save a progress file, a `.json` file you can keep, hand in, or open on another computer;
- "Look at a file", which shows what a file holds and changes nothing;
- import a file, which replaces everything saved on this device after you confirm;
- print a summary with a blank line for your name;
- erase progress on this device (it cannot be undone).

The file can be edited by hand, so it shows practice but is not proof of who did the work. Keep Beamline Lab open in one window at a time.

If you load your own measurements, they are read inside the page and are not uploaded. They are kept only until you leave or reload, unless you tick "keep on this device". They are left out of a progress file unless you tick the box on the export page. Use phantom or QA data, not patient data. Patient identifiers in DICOM files are skipped.

## Keyboard use

`?` lists every shortcut. Escape closes a dialog or menu. Arrow keys move through tabs and choices. In questions, `A` to `D` (or `1` to `4`) answers and `Enter` moves on. On the bench, `Ctrl+Z` and `Ctrl+Y` undo and redo. "Reduce motion" is a switch in the navigation footer.

## Troubleshooting

- **A red notice says "Your progress is not being saved".** The browser refused storage (it may be full, blocked by a policy, or a private window). Work is kept only until the window closes. Use "Save a progress file" in the notice, or open the page in a normal window.
- **Edge is missing.** The installed program opens the page in your default browser instead. That browser then holds your progress, separately from any Edge window. Export and import to move it.
- **"The program file is missing".** Run setup again.
- **Setup says to close Beamline Lab.** Close the window, then run setup again.

Beamline Lab is open source: see LICENSE and LICENSE-CONTENT.md in the repository.
