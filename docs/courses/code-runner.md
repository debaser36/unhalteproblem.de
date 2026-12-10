# Code runner

Compiles and runs learners' C code on the server (D2).

## Threat model

Assume every submission is hostile. It may try to read secrets, reach Postgres
or the internal network, exhaust CPU, memory, processes or disk, send spam,
mine cryptocurrency, or escape the sandbox.

**Compiling is untrusted too.** `#include "/etc/passwd"` can leak files through
error messages, and small macros or templates can use gigabytes of memory. The
compiler runs inside the sandbox, not only the resulting program.

## Placement (Proposed)

A service of its own (`services/runner`), never a child process of the backend.
The backend's container holds the database and OIDC secrets and is limited to
256 MiB, so it is the wrong place for both security and capacity.

```text
browser -> nginx -> backend (session, quotas) -> runner (queue, cap) -> sandbox per run
```

The runner has no secrets and no database access. Each run gets a fresh sandbox
without network, with a read-only toolchain and a small temporary directory,
under an unprivileged user, and is destroyed afterwards.

### Sharing the web server

The runner is on the same machine as the website and the database (D6), so:

- **Kernel exposure is the main risk.** A plain container shares the host's
  kernel. **Proposed:** gVisor, which puts its own kernel between the program and
  the host. nsjail or bubblewrap with a strict seccomp filter is the lighter
  alternative. The prototype decides (D41).
- The runner and all its sandboxes share one systemd slice with fixed CPU, memory
  and process limits, and a lower CPU weight than nginx, Postgres and the backend.
- Only the backend can reach the runner, and sandboxes have no network at all,
  not even to the host's `127.0.0.1`.
- `RUNNER_ACCESS` turns code running off without taking the courses down.

## Queue

- Runs wait in a queue of limited length (D7). Leaving the page or cancelling
  frees the place in the queue and stops a run that has already started.
- A run counts against the quota when it is accepted. A rejected run does not.
- Learners' runs go before the checks of a publication ([editor.md](editor.md)), which do
  not count against a quota.

## Limits

Every limit is an environment variable (D29), read and validated at startup like the
existing ones (`CONTACT_RATE_LIMIT`, ...). The names are **proposed**. Defaults are
chosen in the dev shell (D44), and are
documented in the README of the service that reads them, not here.

| Variable                    | Read by | Limits                                           |
| --------------------------- | ------- | ------------------------------------------------ |
| `RUNNER_ACCESS`             | backend | Who can run code: `off`, `editors` or `everyone` |
| `RUNNER_RATE_LIMIT`         | backend | Runs per client and window                       |
| `RUNNER_RATE_LIMIT_WINDOW`  | backend | Length of that window                            |
| `RUNNER_CLIENT_CONCURRENCY` | backend | Runs of one client at the same time              |
| `RUNNER_MAX_SOURCE_SIZE`    | backend | Size of the submitted code                       |
| `RUNNER_CONCURRENCY`        | runner  | Runs at the same time, in total                  |
| `RUNNER_QUEUE_LENGTH`       | runner  | Runs waiting for a free slot                     |
| `RUNNER_QUEUE_TIMEOUT`      | runner  | Longest wait in the queue                        |
| `RUNNER_COMPILE_TIMEOUT`    | runner  | Time for compiling                               |
| `RUNNER_RUN_TIMEOUT`        | runner  | Time for running (wall clock)                    |
| `RUNNER_MEMORY_LIMIT`       | runner  | Memory per run                                   |
| `RUNNER_PROCESS_LIMIT`      | runner  | Processes per run                                |
| `RUNNER_OUTPUT_LIMIT`       | runner  | Output per run                                   |

- The concurrency cap and the rate limit solve different problems. The cap protects
  the server, the rate limit keeps one person from taking every slot. Both are needed.
- The cap and the queue are in the runner, so a bug or a second backend instance
  cannot bypass them.
- The existing limiters (`effect/persistence` `RateLimiter`) keep their state in
  memory and reset on restart. That is acceptable here.
- nginx and the backend limit request bodies to 32 KiB. `RUNNER_MAX_SOURCE_SIZE` has to
  stay below that, with room for the JSON around the code, or the body limit has to be
  raised for this one endpoint.

## Development

The dev shell runs the same sandbox as production (D44). It needs Linux. Names are
**proposed**.

- **`stack up` also starts the runner**, so exercises work in the local website. There is
  no mode without the sandbox, not even for development: code that only works outside it
  would fail in production.
- **`stack sandbox file.c`** compiles and runs one file in the sandbox and prints the
  result, the time and the memory used. It needs neither the website nor the database.
- **One definition for both.** The toolchain and the sandbox's configuration are in one
  Nix file, which the dev shell and the production module use. What is tested is what is
  deployed.
- **The server's size is simulated.** The runner and its sandboxes get a CPU quota of 4
  cores, like the server. The laptop has less memory than the server, so limits that
  work on it also fit there.
- **The attack tests are part of the runner's test suite** and run in the dev shell, so
  every change to the sandbox is tested against them.

On the laptop the sandbox runs as a normal user, on the server as a system service. The
**self-test at startup** covers such differences: it runs a small program under gdb and one
with AddressSanitizer, and checks that the network and the host's files are out of reach
and that the memory limit works. If one of these fails, the runner refuses all runs and
logs why, and the website shows that running code is unavailable.

## Checking exercises

- `exit(0)` in learner code must not count as a pass. The test harness has to
  report explicitly that every test ran.
- Learner code shares a process with the tests, so a determined learner can fake
  a pass. That only cheats themselves.
- Compiler errors should refer to the learner's file and line numbers, not to
  the generated test wrapper.
