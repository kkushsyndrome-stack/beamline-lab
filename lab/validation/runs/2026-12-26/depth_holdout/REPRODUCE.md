# Frozen normalized and symmetry scorer reproduction

The normalized and symmetry entry points now reconstruct their scorer from tracked frozen rules and the historical Git source, rather than executing an unchecked ignored scorer. This repair changes no frozen inputs, scored data or previous conclusions.

From the repository root, the following commands verify inputs and regenerate scorer text in memory without importing the generated module, transporting histories or writing generated files:

```powershell
node lab/validation/runs/2026-12-26/depth_holdout/normalized.mjs co60 --dry-run
node lab/validation/runs/2026-12-26/depth_holdout/normalized.mjs mrl7 --dry-run
node lab/validation/runs/2026-12-26/depth_holdout/symmetry5m.mjs --dry-run
node lab/validation/runs/2026-12-26/depth_holdout/reproduce-check.mjs
```

Observed checks on 26 December 2026: all three dry runs succeeded. The regenerated normalized Co-60 scorer SHA-256 was `35fefcc64743b20fb12820589147714c8358ce41c1d5766ab78c44b12445a9c0`, exactly the pre-existing symmetry freeze. The regenerated MRL scorer SHA-256 was `ad13c9c32a870069d8ab54c50a2543c52a38b73b54c6d82d7b92a84186c3ce8c`, equal to the existing generated file; this MRL hash was observed during repair and is not a new preregistration. Tracked-only reconstruction, bypassing all ignored caches, matched both scorers byte for byte. The negative checks rejected modified engine, spectrum and normalized scorer bytes and absent/duplicate substitution markers. No new transport was run, so no numerical dose or uncertainty rerun is claimed.

`reproduce.mjs` verifies the tracked engine and spectrum against `frozen.json` before execution, and verifies any existing local copies as well. It obtains `lab/tools/strip_square.mjs` from Git commit `79aa88645dea93b144200d98e2fecd373bf76970`, restores the original CRLF snapshot encoding, and requires the frozen scorer hash. Current `lab/tools/strip_square.mjs` has later parity-check changes and does not match that historical frozen hash. Every instrumentation substitution and the scorer truncation marker must occur exactly once. Existing ignored base and normalized scorers must match reconstruction if present. The original normalized anchors are used directly from `normalized/frozen.json`; the changed production TPS formula is not executed to recreate historical anchors.

For an intentional future transport, omit `--dry-run` from the appropriate command. Missing ignored engine and spectrum files are materialized from verified tracked inputs, and the generated scorer is written under `lab/local/finish/depth` before execution. Existing mismatching caches stop execution and must be investigated; they are never silently trusted or overwritten. These transport entry points print JSON to stdout as before; they do not overwrite saved result JSON automatically.

Limits: the pinned Git commit must be available locally, so a shallow clone may need its history restored. Frozen byte hashes reflect Windows CRLF input files; altered checkout encodings fail explicitly. The legacy normalized scorer hash includes absolute workspace paths, so the symmetry freeze is reproducible at the recorded `C:/Users/nefar/beamline-lab` location and fails explicitly after relocation. This repair does not redefine that frozen hash. The dry runs validate provenance and generated scorer text, not transport performance or scientific acceptance gates. Historical freeze modes retain their existing refusal to overwrite frozen rules.
