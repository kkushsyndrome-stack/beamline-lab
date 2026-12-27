# Reproducing the depth and width experiments

Run these commands from the repository root with Node.js 24 and Git. The checkout must include commits `79aa88645dea93b144200d98e2fecd373bf76970` and `bf9039fb43cc9926c6530e8ecadfd9b0973de173`. A shallow checkout may lack these objects.

## Check the inputs

```powershell
$d = 'lab/validation/runs/2026-12-26/depth_holdout'
node "$d/reproduce-check.mjs"
```

This checks the reconstructed scorers, tests rejection of changed inputs and missing or duplicated markers, and invokes all nine entry points in dry-run mode. Each entry point reports its beam, seed, history count and scorer digest without transporting particles. The check compares the first three fields with the corresponding saved result.

## Repeat the calculations

Omit `--dry-run` on a command below to print one fresh result as JSON. None of the commands overwrites the saved results. For a clean checkout, complete the first calculation before running others in parallel so that the shared input snapshots are ready.

```powershell
node "$d/run.mjs" co60 --dry-run
node "$d/run.mjs" mrl7 --dry-run
node "$d/parity.mjs" co60 --dry-run
node "$d/parity.mjs" mrl7 --dry-run
node "$d/normalized.mjs" co60 --dry-run
node "$d/normalized.mjs" mrl7 --dry-run
node "$d/symmetry5m.mjs" --dry-run
node "$d/wide/run.mjs" prior_seed --dry-run
node "$d/wide/run.mjs" independent --dry-run
```

The two base results are `co60.json` and `mrl7.json`. Sparse parity uses the same seeds and adds `_parity` to those names. The other results are in `normalized/`, `symmetry5m/` and `wide/`. Compare parsed JSON with only `cpuSeconds` excluded. Preserve the signs, reported uncertainties and failure flags. The original protocols and acceptance gates remain in their respective `frozen.json` files. Freeze commands refuse to overwrite them.

## How the replay works

- The engine, spectrum and original strip scorer come from `79aa886`. The engine and strip scorer use the original CRLF encoding and the spectrum uses LF. Each byte sequence must match its SHA-256 in the frozen specification. Changes to the current production engine and planning formula do not enter these calculations.
- The rules, including the original normalized anchors, are compared with `bf9039f` after normalizing line endings. The old checkout label comes from the reproduction note in that commit. It is used only to reconstruct the original scorer text for digest verification. No file is opened at the recorded location.
- The normalized cobalt scorer has SHA-256 `35fefcc64743b20fb12820589147714c8358ce41c1d5766ab78c44b12445a9c0` and the wide scorer has `46e62d77840ac617141e410d84454763cc1e618252b295a944530bd108e740d5`. The normalized MR digest `ad13c9c32a870069d8ab54c50a2543c52a38b73b54c6d82d7b92a84186c3ce8c` was observed during reconstruction and was never a preregistered gate.
- The runtime substitutes exactly two local helper imports and the two verified engine and spectrum paths. Reversing those four substitutions must restore the original text exactly. Transport materializes missing input snapshots under `lab/local/finish/depth/` and runs the reconstructed scorer in memory. Existing snapshots and applicable generated files must match. Investigate any mismatch before proceeding. Cached generated programs are never imported.

## Replay on 27 December 2026

On Windows with Node.js 24.19.0, a separate LF checkout started with no ignored snapshots and a path containing spaces, an apostrophe and a number sign. All nine full calculations reproduced every saved JSON field except CPU time. They covered 17 million particle histories including repeated seeds, 935 dose rows and 102 symmetry rows. The normalized cobalt run retained three symmetry failures out of 17 and the separate five-million-history symmetry run retained one. Both wider-volume runs retained zero symmetry failures. The unchanged failures are part of the result.

This checks reproduction of these historical calculations on the tested platform. It provides no new independent reference data and leaves the original conclusions and tolerances unchanged.
