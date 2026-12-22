#!/bin/bash
# Re-time the replay after the bench loop rests and the replay's per-frame writes were cut. The same method as ../visual-v2/run_timing_matrix.sh,
# for the condition that missed (CPU throttled 4x, hardware GPU): 3 scenes x 3 builds x 3 runs, 30 s each, at 1440 x 900. The builds are the
# release baseline (local/visual-v2/baseline.html, kept from the first run), the candidate with the replay closed, and the candidate with it open.
# Before running, from lab: node build.mjs. Results go to local/visual-v2 with the tag t3 (not committed); summarise with
#   node validation/runs/2026-12-22/visual-v2-retime/aggregate_retime.mjs
# About 25 minutes. Nothing else heavy should run meanwhile.
cd "$(dirname "$0")/../../../.." || exit 1
mkdir -p local/visual-v2
{ git rev-parse HEAD; git status --porcelain -- src | head -3; } > local/visual-v2/retime-commit.txt
for scene in shower orbits ere; do for pass in 1 2 3; do
  case $(( (pass + ${#scene}) % 3 )) in 0) order="base closed open";; 1) order="closed open base";; *) order="open base closed";; esac
  for v in $order; do
    case $v in base) phase=before; rep="";; closed) phase=after; rep="BL_REPLAY=closed";; open) phase=after; rep="";; esac
    echo "== throttle $scene $pass $v"
    env BL_THROTTLE=4 $rep BL_VIEW=1440x900 BL_SCENES=$scene BL_TAG="t3-throttle-$scene-$v-$pass" node tools/visual_browser.mjs $phase timing 30 1 2>&1 | tail -1 | cut -c1-60
  done
done; done
echo MATRIX-DONE
