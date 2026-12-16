# Beamline Lab: educator guide

For supervisors, educators and hospital IT staff. Trainees should read the user guide.

## What it is and is not

Beamline Lab is an offline teaching simulator for medical physics trainees in three pathways: radiation oncology, diagnostic imaging, and health physics and radiation safety. It offers lessons, simulators, tutorials, assignments, missions and an original question bank.

It is practice between supervised sessions. It does not assess competence and does not replace workplace-based assessment.

- It is not a medical device and is not for clinical use.
- It is not endorsed by, or affiliated with, ACPSEM, the ABR, the AAPM, the IAEA or any manufacturer.
- Its papers (for the radiation oncology, imaging and health physics pathways) are practice in the style of the examinations, not official papers, and do not predict a result. Trainees can choose standard time, 1.25 times, 1.5 times or untimed. Written work and orals are self-marked.
- Its simulators are approximations. The About page lists the limits and the validation report, which is a report from the developers, not a certification.

## Installing for a group, and notes for hospital IT

- **Setup.** `BeamlineLab-Setup-3.0.1.exe` installs for the current Windows user only, into `%LOCALAPPDATA%\Programs\Beamline Lab`. It needs no administrator rights, adds shortcuts, and registers an uninstall entry under Settings > Apps. Each trainee needs setup run under their own Windows account.
- **No network.** The program makes no network calls. Fonts are built in, there are no accounts, and nothing is sent anywhere. The only links to the outside are reference links on the Sources page, which open only if clicked. Study-plan notices are off unless the trainee turns them on, and work only while the page is open.
- **The app window.** Setup's launcher opens the page in Microsoft Edge app mode, with its own profile folder inside the install folder, and uses the default browser if Edge is not found.
- **Unsigned.** The setup program is not digitally signed, so Windows may warn and a managed computer may block it.
- **Silent install.** The `/quiet` switch installs with no windows. It also skips the licence dialogue, so settle the licence terms another way.
- **Without setup.** The single HTML page runs in any modern browser. Its record is held by that browser.
- **Removal.** Uninstalling deletes the install folder, including the saved progress.

## Choosing a pathway and sequence

Each trainee chooses a pathway at first run, and can change it at any time. The About page, "For instructors", suggests four stages: foundations (physics, dosimetry, protection), machines and beams, planning and delivery, then specialities. It is one reasonable plan, not a requirement of any body: reorder it to match your rotations. Imaging trainees' plans start with imaging, and health physics plans with protection. Check modules marked as shared against your own framework: some were written first for radiation oncology.

## Setting work with supervisor plan files

1. Open Learn > Study plan > Supervisor.
2. Give the set a title and, if wanted, a note for trainees. Put no names or personal details in it.
3. Add items: a module, a tutorial, an assignment, a question set, or free text. Give each a due date and minutes. Tick "big item" for a week's warning.
4. Press "Save the plan file (.json)". A file holds up to 300 items and no trainee data.
5. Send the file by email or a shared folder.
6. Each trainee opens Study plan > Plan > "From your supervisor", chooses the file (or pastes its text) and imports it. Its items join their plan marked "Set by supervisor".
7. To change the work, edit the same set in the same copy of the program and save again. The set keeps its identity, so trainees who import the new file get an update, not duplicates, and keep their done ticks. Do not press "Start a new set" for this. The draft lives in your copy's saved state, so keep the file itself too.

## Collecting and reading progress files

Trainees save a file from the Progress file page (Help menu, or About) and hand it in by your usual route. The file name carries a date, not a name. A trainee may enter an optional name or trainee ID, and it goes into the file only while "Put my name in the file" is ticked, so ask trainees to name the file themselves.

Open the Progress file page in your own copy and use "Look at a file" (or "Look at the pasted text"). It shows a summary and changes nothing. Do not use "Import" on your own copy: it replaces your own record.

The summary shows modules read to the end, experiments opened, questions attempted and secure, assignments, written answers (compared with the model answer and self-marked), challenge stars, and missions. A mission credits only what the trainee did after pressing Start. A module's practical share comes from the questions of its finished tutorials. A "By learning outcome" table, with CSV, shows progress against a curriculum's outcomes. A question is secure when its latest answer was right. The "your pathway" figures use the pathway chosen in your copy, so set it to match the trainee. The file also holds assignment answers, the study plan and settings, but the summary does not show plan ticks.

Measured data a trainee chose to keep on their device is left out unless they tick a box on the export page. If a file carries it, the page warns you.

## Reading results honestly

- A progress file can be edited by hand. Its check value catches accidental damage only. It is not proof of who did the work.
- Plan ticks can be set, moved or removed by the trainee, and a trainee can change the due dates of your items.
- Assignments and written answers are self-compared and self-marked. Timed papers are done under no supervision.
- The file does not show how long the work took, or under what conditions.
- Use it as a record of practice and a prompt for conversation, not as an assessment result.

## Using it in a session

Ctrl+K is the one search. Pages open calm, with secondary panels folded and less common actions in More menus. The Pause motion button stops motion that starts by itself, and every chart has a table and summary, which helps trainees who cannot use the picture.

## Shared computers

The program has no trainee switcher. One Windows user has one install and one record, and one browser profile has one record. Give each trainee their own Windows account, or, on a shared account, have each trainee save a progress file and then use "Erase progress on this device" before the next person starts. Import restores a trainee's file. Private windows do not save at all.

## Privacy

Everything a trainee does stays in the browser on that computer. Nothing is uploaded. Their own measurements are read inside the page and forgotten when it closes unless "keep on this device" is ticked. Patient identifiers in DICOM files are never read, and such files trigger a notice recommending phantom or QA data. Tell trainees to use phantom or QA data only, and follow your department's policy on where measured machine data may be shown.

## Updating

Close the program, then run the newer setup. It installs over the old copy and does not delete the profile folder, but have trainees save a progress file first. An older version refuses a file in a newer format. The About page shows the version and build date.

## Reporting errors

Open an issue on the project's repository. Give the version and build date from the About page, the pathway, the page you were on, what you expected and what happened. Leave out personal and patient data, and attach a progress file only after checking what it holds.

Beamline Lab is open source: see LICENSE and LICENSE-CONTENT.md in the repository.
