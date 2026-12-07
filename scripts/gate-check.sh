#!/usr/bin/env bash
# One-command screensaver identity gate (polish item #7).
#
# Paused captures (?paused=1 — the only valid deterministic baseline, AGENTS
# invariant 6/13) for a fixed set of queries, compared byte-for-byte against
# the shots/gatecheck-*.png baselines. First run WRITES the baselines; every
# later run must be byte-identical. Rebuild (npm run build) before running.
set -u
cd "$(dirname "$0")/.."

names=(day dusk night)
queries=(
  "clock=fixed&time=12:00&dist=60000"
  "clock=fixed&time=19:00&dist=100000"
  "clock=fixed&time=00:30&dist=150000"
)

fail=0
for i in "${!names[@]}"; do
  base="shots/gatecheck-${names[$i]}.png"
  tmp="shots/.gatecheck-tmp.png"
  node scripts/paused-shot.mjs --query "${queries[$i]}" --out "$tmp" >/dev/null || { echo "CAPTURE FAIL ${names[$i]}"; fail=1; continue; }
  if [ ! -f "$base" ]; then
    mv "$tmp" "$base"
    echo "BASELINE WRITTEN ${names[$i]}"
  elif cmp -s "$base" "$tmp"; then
    echo "PASS ${names[$i]}"
  else
    echo "FAIL ${names[$i]}"
    fail=1
  fi
done
rm -f shots/.gatecheck-tmp.png
[ $fail -eq 0 ] && echo "identity gate OK"
exit $fail