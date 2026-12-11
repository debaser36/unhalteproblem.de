# Runs one C file in the code runner's sandbox (gVisor, no network, only the
# toolchain visible) with the limits of one run, and reports the result, time,
# memory and CPU used. Wrapped by nix/sandbox/default.nix, which sets
# SANDBOX_CONFIG and SANDBOX_BUILD_AND_RUN; inside `nix develop` it is
# `stack sandbox`.
#
# The limits use the runner's variable names (docs/courses/code-runner.md).
# The defaults here are the prototype's, not the production values.
timeout=${RUNNER_TIMEOUT:-10}
memory_limit=${RUNNER_MEMORY_LIMIT:-256M}
process_limit=${RUNNER_PROCESS_LIMIT:-32}
output_limit=${RUNNER_OUTPUT_LIMIT:-64K}

# gVisor itself runs about 170 host threads (it is written in Go). Learners'
# processes are limited inside the sandbox (RLIMIT_NPROC); this host limit is
# only a safety net, high enough that gVisor never reaches it.
host_task_limit=1024

usage() {
  cat <<EOF
Usage: stack sandbox [--no-asan] [--timeout SECONDS] file.c [args...]
       stack sandbox --exec [--src file.c] [--timeout SECONDS] command [args...]

  file.c        compiled with -Wall -Wextra -g -O0 and AddressSanitizer, then
                run with args. Available inside as /src/main.c.
  --no-asan     build without AddressSanitizer
  --timeout     time for the whole run, build included (default: $timeout)
  --exec        run any command in the sandbox instead, e.g. gdb, for trying
                things out. The current folder's files are not visible;
                pass a file as --src file.c to get it as /src/main.c.

Limits of one run (environment variables, defaults in brackets):
  RUNNER_TIMEOUT        seconds for the whole run [$timeout]
  RUNNER_MEMORY_LIMIT   memory, gVisor and /tmp included [$memory_limit]
  RUNNER_PROCESS_LIMIT  processes and threads of the program [$process_limit]
  RUNNER_OUTPUT_LIMIT   output, stdout and stderr together [$output_limit]
  Two cores per run.

Needs a systemd user session: the run gets its own cgroup.
EOF
}

asan=1 exec=0 src=
while [ $# -gt 0 ]; do
  case $1 in
    --no-asan) asan=0 ;;
    --timeout) timeout=${2:?--timeout needs seconds}; shift ;;
    --exec) exec=1 ;;
    --src) src=${2:?--src needs a file}; shift ;;
    -h | --help) usage; exit 0 ;;
    *) break ;;
  esac
  shift
done

if [ "$exec" = 0 ]; then
  src=${1:-}
  [ -n "$src" ] || { usage >&2; exit 2; }
  shift
fi
[ "$exec" = 0 ] || [ $# -gt 0 ] || { usage >&2; exit 2; }
[ -z "$src" ] || src=$(realpath -- "$src")

# --- cgroups ---------------------------------------------------------------
#
# Each run needs a cgroup subtree of its own, which systemd hands out
# ("delegates"). On the server the runner's service gets one; here a scope of
# the user's systemd stands in for it. The script re-starts itself inside.
# All runs share runner.slice, where the CPU of all runs together can be
# limited (`systemctl --user set-property runner.slice CPUQuota=300%`).
if [ -z "${SANDBOX_IN_SCOPE:-}" ]; then
  export SANDBOX_IN_SCOPE=1
  again=()
  [ "$asan" = 1 ] || again+=(--no-asan)
  [ "$exec" = 0 ] || again+=(--exec)
  [ -z "$src" ] || [ "$exec" = 0 ] || again+=(--src "$src")
  again+=(--timeout "$timeout")
  [ "$exec" = 1 ] || again+=("$src")
  exec systemd-run --user --scope --quiet --collect --expand-environment=no \
    --slice=runner.slice -p Delegate=yes -- "$0" "${again[@]}" "$@"
fi

# Inside the scope: this script moves to "supervisor", gVisor runs in "run".
# A process may only sit in a leaf of the tree, and the supervisor has to
# survive when the run is killed, to measure and report.
scope=/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)
mkdir "$scope/supervisor" "$scope/run"
echo $$ >"$scope/supervisor/cgroup.procs"
echo "+memory +pids +cpu" >"$scope/cgroup.subtree_control"
cg=$scope/run
echo "$memory_limit" >"$cg/memory.max"
echo 0 >"$cg/memory.swap.max"
# Out of memory kills the whole run, not one random process in it.
echo 1 >"$cg/memory.oom.group"
echo "$host_task_limit" >"$cg/pids.max"
# Two cores: gVisor starts on several at once, so a single run takes 1.4 s
# instead of 2 s. Under full load runner.slice shares out the cores anyway.
echo "200000 100000" >"$cg/cpu.max"

# --- the run ---------------------------------------------------------------

# One folder per run: the bundle (config.json and an empty root), the
# learner's file, gVisor's state and the output. All deleted afterwards.
run=$(mktemp -d)
id=sandbox-$$
# shellcheck disable=SC2329  # called by the trap below
cleanup() {
  echo 1 >"$cg/cgroup.kill" 2>/dev/null || true
  runsc --rootless --root "$run/state" delete --force "$id" >/dev/null 2>&1 || true
  rm -rf "$run"
}
trap cleanup EXIT

mkdir -p "$run/rootfs" "$run/src"
# The sandbox runs as nobody, so its files have to be world-readable.
chmod 755 "$run" "$run/src"
if [ -n "$src" ]; then
  cp -- "$src" "$run/src/main.c"
  chmod 644 "$run/src/main.c"
fi

if [ "$exec" = 1 ]; then
  args=$(jq -n '$ARGS.positional' --args -- "$@")
else
  flags=()
  [ "$asan" = 1 ] || flags+=(--no-asan)
  args=$(jq -n '$ARGS.positional' --args -- "$SANDBOX_BUILD_AND_RUN" "${flags[@]}" "$@")
fi

jq --argjson args "$args" --arg src "$run/src" --argjson nproc "$process_limit" '
  .process.args = $args
  | .process.rlimits = [ { type: "RLIMIT_NPROC", hard: $nproc, soft: $nproc } ]
  | .mounts += [ { destination: "/src", type: "bind", source: $src, options: [ "rbind", "ro" ] } ]
' "$SANDBOX_CONFIG" >"$run/config.json"

# --file-access-mounts=exclusive lets gVisor cache what it reads from the bind
# mounts, which nobody changes from outside (11 % less CPU per run).
# Output goes to a file, cut one byte after the limit so that going over is
# visible. When `head` stops reading, the run is killed: gVisor does not pass
# the closed pipe on to the program, which would write on until the time limit.
# If the run has already ended, the kill changes nothing.
output_bytes=$(numfmt --from=iec "$output_limit")
start=$(date +%s%N)
set +e
# `timeout` stays in the supervisor; the shell it starts moves into the run's
# cgroup and becomes runsc.
# shellcheck disable=SC2016  # $1 and $@ are meant for the inner shell
timeout --kill-after=2 "$timeout" \
  bash -c 'echo $$ >"$1/cgroup.procs"; shift; exec "$@"' _ "$cg" \
  runsc --rootless --network=none --file-access-mounts=exclusive \
    --root "$run/state" run --bundle "$run" "$id" 2>&1 \
  | { head -c $((output_bytes + 1)) >"$run/output"; echo 1 >"$cg/cgroup.kill"; }
status=${PIPESTATUS[0]}
set -e
ms=$((($(date +%s%N) - start) / 1000000))

# Whatever is left of the run (gofer, sandbox) goes now, before measuring.
echo 1 >"$cg/cgroup.kill"

head -c "$output_bytes" "$run/output"
# The result line starts on a line of its own.
if [ -n "$(head -c "$output_bytes" "$run/output" | tail -c 1)" ]; then echo; fi
memory_peak=$(($(cat "$cg/memory.peak") / 1048576))
cpu_ms=$(($(sed -n 's/^usage_usec //p' "$cg/cpu.stat") / 1000))
oom_kills=$(sed -n 's/^oom_kill //p' "$cg/memory.events")

if [ "${oom_kills:-0}" -gt 0 ]; then
  result="stopped: memory limit ($memory_limit)"
elif [ "$status" = 124 ] || { [ "$status" = 137 ] && [ "$ms" -ge $((timeout * 1000)) ]; }; then
  result="stopped: time limit (${timeout}s)"
elif [ "$(stat -c %s "$run/output")" -gt "$output_bytes" ]; then
  result="stopped: output limit ($output_limit)"
elif [ "$status" = 125 ]; then
  result="did not compile"
else
  result="exit status $status"
fi
echo "--- $result | ${ms} ms, ${cpu_ms} ms CPU, ${memory_peak} MiB peak (gVisor and /tmp included)" >&2
exit "$status"
