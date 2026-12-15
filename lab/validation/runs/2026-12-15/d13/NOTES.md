# D-13, germanium branch of detFrac (15 Dec 2026)

## Fixed
`src/mods/hpfield.js` detFrac: germanium now subtracts a coherent share. The share is the XCOM coherent mass cross-section of Z = 32 (21 rows, 0.015 to 4 MeV, embedded as `GE_COH` with a comment citing `validation/runs/2026-12-14/xcom/xcom_elements.txt`), interpolated log-log with `BL.B.muAt`, divided by the total mass cross-section the branch already uses (`ELEMENT_MU[32]`, which includes coherent). It is capped at `1 - pc - pp`, as for the other detectors. pe = 1 - pc - pp - pr for every detector now. (The engine does keep a Z = 32 coherent table internally, but it is not exported and engine.js was out of bounds.)

The Compton share for germanium is still the free-electron Klein-Nishina estimate; that is a separate approximation, not touched.

## Expected value that moved
| value | before | after | reason |
|---|---|---|---|
| hpfieldspec:2.1, HPGe peak efficiency at 662 keV | 0.00284 | 0.00186 | coherent scattering (about 2% of interactions in Ge at 662 keV) was counted as photoelectric absorption, inflating the full-energy fraction; now removed. Answer and explanation ("about one in nine", was "one in six") updated in `src/content/t_hpfield.js` line 124 |

## Remaining
- `src/mods/a_nm.js` (water-sphere photon walk, about line 630-634): `if (r.u() >= pC) { dep += E; break; }` books everything but Compton as absorbed, including coherent. Left because a correct fix needs a coherent branch with an angular (form-factor) sample, which is a model change; it feeds a nuclear-medicine scatter number, so it should be a deliberate change.
- `src/mods/kv.js` low-energy swapped table (about line 278): mu = Compton + absorption only, so coherent is absent from both mu and the shares; self-consistent, so left (this is the page's coherent-off path).
- `src/data.js:91-99`: display of the engine's own pC and pP; no remainder formula.
No other `1 - pc - pp` style formula found in src/ outside engine.js.

## Tests
`node tools/run_tests.mjs hpfield`: 3 of 3 pass (check_bank, smoke 789 of 789 pages, t_hpfield 320 of 320 checks). One earlier run showed a smoke failure (54 pages) while other edits were in progress in the worktree; the rerun passed.
Note: `src/engine.js` shows as modified in git status; not by me.

## Proposed D-13 registry text
Status: closed. "After the coherent-scattering change of 14 December 2026 two analytic formulas still took everything but Compton scattering and pair production as absorbed: the kV page's engine-mode primary line (src/mods/kv.js) and detFrac in src/mods/hpfield.js. Both now subtract coherent scattering: the kV line uses the engine's pR, detFrac uses the engine's pR for the other detectors and, for germanium, the NIST XCOM coherent cross-section of Z = 32 (embedded in hpfield.js, from validation/runs/2026-12-14/xcom/xcom_elements.txt). The HPGe peak efficiency at 662 keV falls from 0.00284 to 0.00186 (expected value in t_hpfield updated). Not part of this item: the nuclear-medicine water-sphere walk in src/mods/a_nm.js still books coherent as absorbed (new item proposed)."
