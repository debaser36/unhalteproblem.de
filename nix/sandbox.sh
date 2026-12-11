# Runs one C file in the code runner's sandbox (gVisor, no network, only the
# toolchain visible) and reports exit status and time. Wrapped by
# nix/sandbox.nix, which sets SANDBOX_CONFIG and SANDBOX_BUILD_AND_RUN; inside
# `nix develop` it is `stack sandbox`.

usage() {
  cat <<EOF
Usage: stack sandbox [--no-asan] [--timeout SECONDS] file.c [args...]
       stack sandbox --exec [--timeout SECONDS] command [args...]

  file.c        compiled with -Wall -Wextra -g -O0 and AddressSanitizer, then
                run with args. Available inside as /src/main.c.
  --no-asan     build without AddressSanitizer
  --timeout     time for the whole run, build included (default: 10)
  --exec        run any command in the sandbox instead, e.g. gdb, for trying
                things out. The current folder's files are not visible;
                pass a file as --src file.c to get it as /src/main.c.
EOF
}

timeout=10 asan=1 exec=0 src=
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

# One folder per run: the bundle (config.json and an empty root), the
# learner's file, and gVisor's state. All of it is deleted afterwards.
run=$(mktemp -d)
id=sandbox-$$
# shellcheck disable=SC2329  # called by the trap below
cleanup() {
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

jq --argjson args "$args" --arg src "$run/src" '
  .process.args = $args
  | .mounts += [ { destination: "/src", type: "bind", source: $src, options: [ "rbind", "ro" ] } ]
' "$SANDBOX_CONFIG" >"$run/config.json"

start=$(date +%s%N)
status=0
timeout --kill-after=2 "$timeout" \
  runsc --rootless --network=none --root "$run/state" run --bundle "$run" "$id" || status=$?
ms=$((($(date +%s%N) - start) / 1000000))

case $status in
  124) result="timed out after ${timeout}s" ;;
  125) result="did not compile" ;;
  *) result="exit status $status" ;;
esac
echo "--- $result, ${ms} ms (sandbox start included)" >&2
exit "$status"
