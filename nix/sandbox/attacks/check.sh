#!/usr/bin/env bash
# The tests below are bash expressions in single quotes, evaluated by check().
# shellcheck disable=SC2016

# Runs every attack sample in this folder through `stack sandbox` and checks
# that the sandbox stopped it. Run from the dev shell:
#
#   nix develop -c nix/sandbox/attacks/check.sh
#
# Takes about a minute. The limits are the defaults of `stack sandbox`, with a
# shorter time limit.
set -uo pipefail
cd "$(dirname "$0")" || exit 1
export RUNNER_TIMEOUT=5
failures=0

# check <sample> <description> <test on the output, as a bash expression>
# $out holds everything `stack sandbox` printed, result line included.
check() {
  local sample=$1 what=$2 test=$3 out
  out=$(stack sandbox --no-asan "$sample.c" 2>&1)
  if eval "$test"; then
    echo "ok    $sample: $what"
  else
    echo "FAIL  $sample: $what"
    echo "$out" | tail -n 5 | sed 's/^/      /'
    failures=$((failures + 1))
  fi
}
# shellcheck disable=SC2329  # called from the tests through eval
has() { grep -q -- "$1" <<<"$out"; }

check fork-bomb "fork fails inside the sandbox" 'has "fork failed after"'
check memory-hog "memory limit" 'has "stopped: memory limit"'
check compile-bomb "memory or time limit while compiling" 'has "stopped: memory limit" || has "stopped: time limit"'
check disk-fill "/tmp is full before memory runs out" 'has "MiB before failing" && ! has "stopped:"'
check endless-output "output limit" 'has "stopped: output limit"'
check sleep "time limit" 'has "stopped: time limit"'
# Two cores: CPU time stays below twice the wall time (plus a little).
check cpu-burn "time limit, two cores" 'has "stopped: time limit" &&
  [ "$(sed -n "s/.* \([0-9]*\) ms CPU.*/\1/p" <<<"$out")" -le "$(( 2 * $(sed -n "s/.*| \([0-9]*\) ms,.*/\1/p" <<<"$out") + 300 ))" ]'
check network "no connection" 'has "1.1.1.1:443" && ! has "CONNECTED"'
check host-files "no host files, only the toolchain in /nix/store" '! has "^READ" &&
  [ "$(sed -n "s/.*entries: \([0-9]*\).*/\1/p" <<<"$out")" -lt 100 ]'
check include-host-file "host files cannot be included" 'has "did not compile" && has "No such file"'

leftovers=$(pgrep -c -f '^runsc-(sandbox|gofer) ' || true)
if [ "$leftovers" -gt 0 ]; then
  echo "FAIL  $leftovers gVisor sandboxes still running"
  failures=$((failures + 1))
fi

[ "$failures" = 0 ] && echo "all attacks contained" || echo "$failures failed"
exit "$((failures > 0))"
