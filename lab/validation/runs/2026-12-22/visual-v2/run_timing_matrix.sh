#!/bin/bash
# Re-time the replay against the release it was built on: 3 scenes x 2 conditions x 3 runs x 3 builds, 30 s each, at 1440 x 900.
#   builds:     baseline (the unmodified release, no replay), candidate with the replay closed, candidate with the replay open
#   conditions: CPU throttled 4x on the hardware GPU, and software GL (SwiftShader) unthrottled
# Before running, from lab: node build.mjs (the candidate), and put the baseline build (Beamline-Lab-desktop.html built from the
# release commit, in a clean export) at local/visual-v2/baseline.html. Results go to local/visual-v2 (not committed);
# summarise with: node validation/runs/2026-12-22/visual-v2/aggregate_timing.mjs
# About 45 minutes. Do not run anything else heavy meanwhile: other work on the machine disturbs the numbers (the run records
# how many node and browser processes were busy at the start of each run).
cd "$(dirname "$0")/../../../.." || exit 1
mkdir -p local/visual-v2
{ git rev-parse HEAD; git status --porcelain -- src | head -1; } > local/visual-v2/candidate-commit.txt
for scene in shower orbits ere; do for cond in throttle swift; do for pass in 1 2 3; do
  env_cond="BL_THROTTLE=4"; [ $cond = swift ] && env_cond="BL_SWIFT=1"
  # rotate the order of the three builds so no build always runs first
  case $(( (pass + ${#scene}) % 3 )) in 0) order="base closed open";; 1) order="closed open base";; *) order="open base closed";; esac
  for v in $order; do
    case $v in
      base)   phase=before; rep="";;
      closed) phase=after;  rep="BL_REPLAY=closed";;
      open)   phase=after;  rep="";;
    esac
    echo "== $cond $scene $pass $v"
    env $env_cond $rep BL_VIEW=1440x900 BL_SCENES=$scene BL_TAG="t2-$cond-$scene-$v-$pass" node tools/visual_browser.mjs $phase timing 30 1 2>&1 | tail -1 | cut -c1-60
  done
done; done; done
echo MATRIX-DONE
