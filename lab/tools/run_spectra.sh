#!/bin/bash
# Runs the head spectra, ten seeds at a time. Usage: bash tools/run_spectra.sh <list file>
# Each line of the list: label E0 tW tCu filter tFF electrons-per-seed
cd "$(dirname "$0")/.."
mkdir -p tools/spec
while read -r label e0 tw tcu ff tff n; do
  [ -z "$label" ] && continue
  for s in 1 2 3 4 5 6 7 8 9 10; do
    node tools/spectrum.mjs "$e0" "$tw" "$tcu" "$ff" "$tff" "$n" "$s" > "tools/spec/${label}_${s}.json" &
  done
  wait
  echo "done $label"
done < "$1"
echo ALL DONE
