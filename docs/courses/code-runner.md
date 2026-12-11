# Code runner

Compiles and runs learners' C code on the server (D2).

## Threat model

Assume every submission is hostile. It may try to read secrets, reach Postgres or the
internal network, exhaust CPU, memory, processes or disk, send spam, mine cryptocurrency, or
escape the sandbox.

**Compiling is untrusted too.** `#include "/etc/passwd"` can leak files through error
messages, and small macros can use gigabytes of memory. The compiler runs inside the sandbox,
not only the resulting program. The same goes for gdb.

## Placement (D51)

```text
browser -> nginx -> backend container -- Unix socket --> runner service -> sandbox per run
                    (session, quotas)                    (queue, cap)
```

- **A service of its own** (`services/runner`), started by systemd on the host. It is not a
  container like the backend, whose restrictions (`--cap-drop=ALL`, `--read-only`) would also
  apply to a sandbox inside it.
- **A Unix socket** is the only way in. Its folder contains nothing else and is mounted into
  the backend's container. No port is opened.
- **A contract of its own**, in a small package that only the backend and the runner use
  (**Proposed:** `lib/runner-api`). `lib/api` is the contract with the website and does not
  mention the runner's internals.
- The runner has no secrets and no database access, and its own unprivileged user.
- systemd hands it a part of the cgroup tree (`Delegate=yes`), in which it creates one group
  per run. The runner itself sits in a group of its own beside them, so it survives when a
  run is killed and can still read what the run used.

## Sandbox

Each run gets a fresh sandbox that is destroyed afterwards: no network, not even to the
host's `127.0.0.1`, a read-only toolchain, and a small temporary directory.

- **Kernel exposure is the main risk,** because the database is on the same machine (D6). A
  plain container shares the host's kernel. The sandbox is gVisor (D58), which puts its own
  kernel between the program and the host. It runs everything the runner needs, without root
  (see [What the prototype showed](#what-the-prototype-showed)).
- **Only the toolchain's own files are visible,** not the whole `/nix/store`, which shows how
  the host is configured. The sandbox sees the closure of the toolchain (about 60 store paths,
  mostly gdb and its Python), read-only, plus `/src` with the learner's files, read-only, and
  a small `/tmp` for build output. There is no `/etc`, no `/home` and no `/bin/sh`.
- **Nothing written in the sandbox reaches the host.** `/tmp` disappears with the sandbox, so
  all builds and program starts of one run happen in one sandbox (D52).
- The runner and all its sandboxes share one systemd slice with limits on CPU, memory and
  processes, and a lower CPU weight than nginx, Postgres and the backend.

### The toolchain

gcc runs **without the Nix wrappers** (`nix/sandbox/` writes out the flags they would
add):

- **Starting a process costs about 50 ms in gVisor**, against 1 ms natively. Nix's `ld`
  wrapper starts one `realpath` per library folder: 49 processes and about 3 s for hello
  world. Unwrapped it is 7 processes and about 0.5 s.
- **The wrappers add flags nobody sees.** Their hardening adds `_FORTIFY_SOURCE`, which warns
  at `-O0`, and `-O2` whenever a build passes no `-O`. At `-O2` gcc removes unused
  allocations and variables, so the leak check and gdb see something other than the
  learner's code.
- **Every build passes `-O` explicitly**, `-O0` for learners' code.
- Few process starts are a goal for the whole run, not only for gcc: a shell script that
  calls ten small tools costs half a second.

### What the prototype showed

Measured on the laptop with gVisor's default platform (systrap) and without root:

| What                                          | Result                                       |
| --------------------------------------------- | -------------------------------------------- |
| Starting a sandbox                            | about 0.35 s                                 |
| Build of hello world inside a running sandbox | about 0.5 s, with AddressSanitizer 0.7–0.8 s |
| `stack sandbox file.c`, start to end          | about 1.1 s with AddressSanitizer            |
| gdb, one start inside the sandbox             | 1–1.5 s                                      |
| CPU time of one sandbox, doing nothing        | about 0.7 s                                  |
| CPU time of hello world with AddressSanitizer | about 1.8 s                                  |
| Memory of one sandbox                         | 31 MiB empty, about 45 MiB for hello world   |
| Host threads of one sandbox                   | about 170                                    |

- **gcc, gdb and AddressSanitizer work**, including its leak check, which needs `ptrace`.
  gVisor implements `ptrace` itself, so gdb needs nothing from the host's kernel.
- **gdb cannot switch off address randomization** in gVisor. Addresses differ on every run.
- **KVM was not tried:** the laptop has no `/dev/kvm`, and the server may not have one
  either. The default platform is fast enough apart from process starts. How it does on ARM
  is checked on the server.
- **CPU is the bottleneck, not memory.** The smallest run needs about 1.8 s of CPU time. Of
  a hello world with AddressSanitizer, starting the sandbox takes 0.7 s, starting gcc and
  reading headers 0.3 s, compiling 0.1 s, linking 0.3 s (0.5 s with AddressSanitizer) and
  running 0.2 s (AddressSanitizer's start, 0.05 s without). The compiler's own work is
  small: the cost is starting processes and reading their files in a fresh sandbox.
- **`--file-access-mounts=exclusive` saves 11 %**: gVisor may cache what it reads from the
  bind mounts, which nobody changes from outside. Fewer mounts, the overlay options, a
  larger dentry cache and the Go runtime's settings change nothing worth having.
  `--directfs=false` and the ptrace platform are slower.
- **What would lower it further** changes the design: sandboxes started ahead of time
  (shorter waits, same CPU), restoring a prepared sandbox from a checkpoint, or reusing a
  sandbox for several runs, which this spec rules out (a fresh sandbox per run).

#### Runs at the same time

The whole stack held to 4 cores, `runner.slice` to 3 of them with a lower CPU weight
(`RUNNER_CPU_LIMIT=3`), hello world with AddressSanitizer in a loop, 40 s per row:

| Runs at once | Runs per minute | Time per run (p50) | Backend `/ready` (p95, max) |
| ------------ | --------------- | ------------------ | --------------------------- |
| none         |                 |                    | 4 ms, 4 ms                  |
| 1            | 42              | 1.4 s              | 3 ms, 4 ms                  |
| 2            | 69              | 1.7 s              | 4 ms, 5 ms                  |
| 3            | 81–86           | 2.2–2.3 s          | 5 ms, 10 ms                 |
| 4            | 78              | 3.2 s              | 5 ms, 11 ms                 |
| 6            | 71              | 5.4 s              | 5 ms, 8 ms                  |

- **As many runs at once as `RUNNER_CPU_LIMIT` has cores.** More runs do not finish more:
  each one gets slower, and the total drops a little. The rest waits in the queue.
- **The website stays fast at full load.** The core left over and the lower CPU weight are
  enough.
- **Two cores per run:** gVisor starts on several cores at once, so a single run takes 1.4 s
  instead of 2 s with one core. At full load it makes no difference.
- About 1.4 runs per second at most. With a queue wait of up to 20 s that is a queue of about
  25 runs, and wait and run together stay well below nginx's 60 s.
- **These are laptop numbers** (Intel i7-8650U, 4 of its cores). The server is an ARM machine
  (Ampere, aarch64), so they are measured again there. Until then they are the reference,
  and the defaults (D59) are based on them.

## Runs and the queue

- **One click is one run (D52).** It can contain several builds (with and without
  AddressSanitizer, with tests) and several program starts. They share one slot, one memory
  limit and one time limit. A shorter limit per program start ends endless loops early.
- Runs wait in a queue of limited length (D7). Leaving the page or cancelling frees the place
  in the queue and stops a run that has already started.
- A run counts against the quota when it is accepted. A rejected run does not.
- Learners' runs go before the checks of a publication or a compiler update
  ([editor.md](editor.md)), which do not count against a quota.
- If the runner restarts, waiting and active runs are lost. The learner is asked to try
  again.

## Limits

Every limit is an environment variable (D29), read and validated at startup like the existing
ones (`CONTACT_RATE_LIMIT`, ...). The names are **proposed**. Defaults are chosen in the dev
shell (D44) and listed in D59, until the README of the service that reads them takes them
over.

| Variable                    | Read by | Limits                                           |
| --------------------------- | ------- | ------------------------------------------------ |
| `RUNNER_ACCESS`             | backend | Who can run code: `off`, `editors` or `everyone` |
| `RUNNER_RATE_LIMIT`         | backend | Runs per client and window                       |
| `RUNNER_RATE_LIMIT_WINDOW`  | backend | Length of that window                            |
| `RUNNER_CLIENT_CONCURRENCY` | backend | Runs of one client at the same time              |
| `RUNNER_MAX_SOURCE_SIZE`    | backend | Size of the submitted code, all files together   |
| `RUNNER_CONCURRENCY`        | runner  | Runs at the same time, in total                  |
| `RUNNER_CPU_LIMIT`          | runner  | Cores for all runs together                      |
| `RUNNER_QUEUE_LENGTH`       | runner  | Runs waiting for a free slot                     |
| `RUNNER_QUEUE_TIMEOUT`      | runner  | Longest wait in the queue                        |
| `RUNNER_TIMEOUT`            | runner  | Time for a whole run, builds and checks included |
| `RUNNER_PROGRAM_TIMEOUT`    | runner  | Time for one program start                       |
| `RUNNER_MEMORY_LIMIT`       | runner  | Memory per run                                   |
| `RUNNER_PROCESS_LIMIT`      | runner  | Processes per run                                |
| `RUNNER_OUTPUT_LIMIT`       | runner  | Output per run                                   |

- The concurrency cap and the rate limit solve different problems. The cap protects the
  server, the rate limit keeps one person from taking every slot. Both are needed.
- The cap and the queue are in the runner, so a bug or a second backend instance cannot
  bypass them.
- `RUNNER_ACCESS=editors` means everyone with a `courseEditor:<course>` role.
- `RUNNER_CPU_LIMIT` stays below the server's 4 cores, so the website and the database always
  have some left.
- The existing limiters (`effect/persistence` `RateLimiter`) keep their state in memory and
  reset on restart. That is acceptable here.
- nginx and the backend limit request bodies to 32 KiB. `RUNNER_MAX_SOURCE_SIZE` has to stay
  below that, with room for the JSON around the code, or the body limit has to be raised for
  this one endpoint. Testing a solution in the course editor sends more and has its own
  endpoint with the larger limit for editors.
- nginx gives up on a response after 60 seconds by default. The longest wait in the queue and
  the longest run together have to stay below that, or the limit is raised for this endpoint.

### Limits of one run

Each run has its own cgroup (see [Placement](#placement-d51)). How the limits are enforced
is tested by the attack tests (`nix/sandbox/attacks/`):

- **Memory** (`RUNNER_MEMORY_LIMIT`) covers everything of the run: gVisor itself (30–45 MiB),
  the compiler, the program and `/tmp`, which lives in memory. Going over kills the whole
  run (`memory.oom.group`), and the runner reports it as such. A macro bomb in the compiler
  stops the same way.
- **`/tmp` has a size of its own** (64 MiB), smaller than the memory limit, so filling it
  fails with an error instead of killing the run.
- **Processes** (`RUNNER_PROCESS_LIMIT`) are counted inside gVisor (`RLIMIT_NPROC`), so
  `fork` fails in the program. The host only sees gVisor's own threads, about 170, and its
  limit is a safety net far above that: when gVisor hits it, gVisor crashes instead of
  refusing the `fork`.
- **Output** (`RUNNER_OUTPUT_LIMIT`): the runner stops reading at the limit and kills the
  run. gVisor does not pass the closed pipe on to the program as `SIGPIPE`, so the program
  would otherwise write on until the time limit.
- **CPU:** two cores per run (`cpu.max`), and all runs together share `RUNNER_CPU_LIMIT` in
  one slice. More threads only share those cores.
- **Time** (`RUNNER_TIMEOUT`): the run is killed when it is over. Killing the cgroup ends
  everything in it, gVisor's helper processes included.

## Development

The dev shell runs the same sandbox as production (D44). It needs Linux. Names are
**proposed**.

- **`stack up` also starts the runner**, so exercises work in the local website. Code never
  runs without the sandbox, not even in development.
- **`stack sandbox file.c`** compiles and runs one file in the sandbox and prints the result,
  the time, CPU time and memory used. It needs neither the website nor the database. It has
  the limits of one run, read from the same variables as the runner, with the prototype's
  defaults (`stack sandbox --help`). `stack sandbox --exec` runs any command in the sandbox,
  e.g. gdb. It needs a systemd user session, which hands it the cgroup.
- **One definition for both.** The toolchain and the sandbox's configuration are in
  `nix/sandbox/`, which the dev shell and the production module use. What is tested is
  what is deployed.
- **The server's size is simulated.** The whole stack, website and database included, is held
  to 4 cores, and the runner gets fewer through `RUNNER_CPU_LIMIT`. The laptop has less
  memory than the server, so limits that work on it also fit there.
  Without root, systemd does not hand out the `cpuset` controller, so `AllowedCPUs` is
  silently ignored. Pinning with `taskset -c 0-3` works instead, and child processes keep it.
- **The attack tests are part of the runner's test suite**, so every change to the sandbox is
  tested against them. Until the runner exists they are C files in `nix/sandbox/attacks/`,
  checked by `nix/sandbox/attacks/check.sh` (about a minute).

On the laptop the sandbox runs as a normal user, on the server as a system service. The
**self-test at startup** covers such differences: it runs a small program under gdb and one
with AddressSanitizer, and checks that the network and the host's files are out of reach and
that the memory limit works. If one of these fails, the runner refuses all runs and logs why,
and the website shows that running code is unavailable.

### CI

CI runs the tests and `stack up` on GitHub's machines, which may not allow the sandbox. This is
found out with the runner service (step 5 of the rollout), not in the prototype.

- If it works there, the runner's tests and the end-to-end tests use it.
- If not, the tests that need the sandbox are skipped in CI with a visible notice and have to
  be run in the dev shell. `stack up` then starts without a runner there, and the end-to-end
  tests cover everything except running code.

## Trusting results

- `exit(0)` in learner code must not count as a pass. The test program has to report
  explicitly that every test ran.
- Learner code shares a process with the tests, so a determined learner can fake a pass. That
  only cheats themselves.
- Compiler errors refer to the learner's files and line numbers, not to generated code.
